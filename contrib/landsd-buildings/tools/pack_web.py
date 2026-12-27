"""Make static, independently cacheable web tiles from a verified Island build.

The skyline and the web viewer use identical triangles, UVs and material order.
For the web, preserve first-use order, index repeated vertices and separate the
byte planes of unsigned deltas before gzip. Each .bin includes a small texture
so that a failed or delayed street photo never leaves a building untextured.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import struct
import tempfile

import numpy as np
from PIL import Image
from pack_skyline import BASE, groups, header

SITE = Path(__file__).resolve().parents[3]
PREFIX = struct.Struct("<4sIIIBBBB")
SOURCE = ("3D Visualisation Map (Individualised Models) via CSDI Portal. "
          "The Government of the Hong Kong Special Administrative Region, Lands Department "
          "and relevant organisations own the intellectual property rights in the data and all copies.")


def planes(a):
    """Byte planes of a first-order predictor, modulo the unsigned word size."""
    delta = np.diff(a, axis=0, prepend=np.zeros_like(a[:1]))
    return delta.T.copy().view("u1").reshape(-1, len(a), a.itemsize).transpose(0, 2, 1).tobytes()


def index_mesh(raw):
    unique, first, ids = np.unique(np.frombuffer(raw, "V12"), return_index=True, return_inverse=True)
    order = np.argsort(first)
    vertices = unique[order].view("<u2").reshape(-1, 6)
    # 0xffff is the primitive restart marker for WebGL2 UNSIGNED_SHORT draws.
    indices = np.argsort(order)[ids].astype("<u2" if len(vertices) < 65536 else "<u4")
    if vertices[indices].tobytes() != raw:
        raise ValueError("Indexing changed a triangle")
    packed = gzip.compress(planes(vertices) + planes(indices), compresslevel=7, mtime=0)
    return len(vertices), len(indices), packed


def photograph(src, base, members, count):
    # Fit even the largest building on WebGL2's minimum 2048 px texture size.
    cols = math.ceil(math.sqrt(count))
    side = min(352, (2048 // cols) // 16 * 16)
    rows = (count + cols - 1) // cols
    atlas = Image.new("RGBA", (side * cols, side * rows))
    slot = 0
    for _, _, draws in members:
        for offset, n, flags, high, medium, _ in draws:
            src.seek(base + offset + n * (20 if flags & 1 else 16) + high)
            with Image.open(io.BytesIO(src.read(medium))) as photo:
                inner = photo.convert("RGBA").resize((side - 16, side - 16), Image.Resampling.LANCZOS)
                padded = np.pad(np.asarray(inner), ((8, 8), (8, 8), (0, 0)), mode="wrap")
                atlas.paste(Image.fromarray(padded), (slot % cols * side, slot // cols * side))
            slot += 1
    if slot != count:
        raise ValueError("Missing street photographs")
    out = io.BytesIO()
    atlas.save(out, format="WEBP", quality=74, method=4)
    return side, cols, out.getvalue()


def verify_bin(data, detail, raw):
    """Decode the emitted bytes independently and compare every triangle."""
    mark, nv, ni, length, tiles, alpha, size, cols = PREFIX.unpack_from(data)
    if mark != b"HTX1" or ni % 3 or ni * 12 != len(raw) or not nv:
        raise ValueError("Bad web mesh header")
    end = PREFIX.size + length
    unpacked = gzip.decompress(data[PREFIX.size:end])
    width = 2 if nv < 65536 else 4
    if len(unpacked) != nv * 12 + ni * width:
        raise ValueError("Invalid web geometry size")

    def expand(stream, count, stride, words):
        a = np.frombuffer(stream, "u1").reshape(words, stride, count)
        d = a.transpose(2, 0, 1).copy().view(f"<u{stride}").reshape(count, words)
        return np.cumsum(d, axis=0, dtype=d.dtype)

    vertices = expand(unpacked[:nv*12], nv, 2, 6)
    indices = expand(unpacked[nv*12:], ni, width, 1).ravel()
    if vertices[indices].tobytes() != raw or vertices[:, 3].max() != tiles:
        raise ValueError("Web mesh does not match the source")
    for blob, pitch, columns, fmt in [(data[end:], 96, 16, "WEBP" if alpha else "JPEG"),
                                      (detail, size * 16, cols, "WEBP")]:
        with Image.open(io.BytesIO(blob)) as image:
            if (image.format != fmt or max(image.size) > 2048 or
                    image.size != (pitch * min(columns, tiles + 1), pitch * (tiles // columns + 1))):
                raise ValueError("Bad web texture")
            image.load()


def sheet(args):
    source, dest, key = args
    pack = source / "packs" / (key + ".hki")
    sky = source / "skyline" / (key + ".hkl")
    result = []
    with pack.open("rb") as src, sky.open("rb") as atlas:
        h, s = header(src, b"HKI2"), header(atlas, b"HKL1")
        base, start = src.tell(), atlas.tell()
        if (h["materialVersion"] != 2 or h["reference"] != [836590, 813466] or
                h["sheet"] != key or any(h[k] != s[k] for k in ("sheet", "reference", "revision")) or
                s["bytes"] != pack.stat().st_size):
            raise ValueError("Mismatched source files on " + key)
        seen = set()
        for group, batch in zip(groups(h["models"]), s["batches"], strict=True):
            bounds, offset, image_size, slots, rows, alpha = batch
            if ([[name, sum(d[1] for d in draws)] for name, _, draws in group] != rows
                    or atlas.tell() != start + offset):
                raise ValueError("Mismatched materials on " + key)
            raw = atlas.read(12 * sum(n for _, n in rows))
            nv, ni, mesh = index_mesh(raw)
            side, cols, image = photograph(src, base, group, slots)
            data = PREFIX.pack(b"HTX1", nv, ni, len(mesh), slots - 1, alpha, side // 16, cols)
            data += mesh + atlas.read(image_size)
            verify_bin(data, image, raw)
            name = hashlib.sha256(data + image).hexdigest()[:20]
            folder = dest / name[:2]
            folder.mkdir(exist_ok=True)
            (folder / (name + ".bin")).write_bytes(data)
            (folder / (name + ".webp")).write_bytes(image)
            fresh = {m[0] for m in rows} - seen
            seen.update(fresh)
            slot = 0
            footprints = []
            for ident, box, parts in group:
                footprints.append([ident, box, slot, len(parts)])
                slot += len(parts)
            result.append([name, bounds, len(fresh), ni // 3, len(data), len(image), footprints])
        if atlas.tell() != sky.stat().st_size or len(seen) != len(h["models"]):
            raise ValueError("Missing buildings on " + key)
        return result, seen, h["revision"]


def build(source, target, jobs):
    area = json.loads((source / "area.json").read_text())
    sizes = {f.stem: f.stat().st_size for f in (source / "packs").glob("*.hki")}
    if (not sizes or sizes != area["sheets"] or area["reference"] != [836590, 813466]
            or not area["rings"] or area["scale"] != 4):
        raise ValueError("Run build_area.py against a complete pack set first")
    if target.exists():
        raise FileExistsError(f"Choose a new output directory. {target} already exists.")
    target.parent.mkdir(parents=True, exist_ok=True)
    rows, ids, dates = [], set(), []
    with tempfile.TemporaryDirectory(dir=target.parent, prefix=".building-") as scratch:
        dest = Path(scratch) / "tiles"
        dest.mkdir()
        with ProcessPoolExecutor(jobs) as pool:
            results = pool.map(sheet, [(source, dest, k) for k in sorted(sizes)])
            for i, (batch, members, rev) in enumerate(results, 1):
                if not ids.isdisjoint(members):
                    raise ValueError("Building present in two sheets")
                ids.update(members)
                rows.extend(batch)
                dates.append(datetime.fromtimestamp(rev / 1000, timezone.utc).date().isoformat())
                if i % 10 == 0:
                    print(i, "sheets,", len(ids), "models,", len(rows), "tiles,",
                          round(sum(r[4]+r[5] for r in rows)/1e6, 1), "MB", flush=True)
        if len(ids) != area["expected"] or len({r[0] for r in rows}) != len(rows):
            raise ValueError("Duplicate tile key or incomplete survey")
        manifest = dict(format="HTX1", source=SOURCE, reference=area["reference"],
                        sheets=len(sizes), revisions=[min(dates), max(dates)], models=len(ids),
                        triangles=sum(r[3] for r in rows), tiles=rows)
        coast = {k: area[k] for k in ("source", "reference", "scale", "shoreBufferMetres", "rings")}
        for name, obj in [("index", manifest), ("coast", coast)]:
            (dest / (name+".json")).write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False,
                                                         separators=(",", ":")), encoding="utf-8")
        dest.rename(target)
    print("Verified", len(ids), "models,", manifest["triangles"], "triangles,",
          sum(r[4] for r in rows), "base bytes,", sum(r[5] for r in rows), "detail bytes")


def enrich(source, target):
    """Attach per-building bounds without rebuilding the verified web meshes."""
    index_path = target / "index.json"
    manifest = json.loads(index_path.read_text(encoding="utf-8"))
    if manifest.get("format") != "HTX1" or not manifest.get("tiles"):
        raise ValueError("Missing HTX1 web index")
    position, names = 0, set()
    for pack in sorted((source / "packs").glob("*.hki")):
        skyline = source / "skyline" / pack.with_suffix(".hkl").name
        with pack.open("rb") as src, skyline.open("rb") as atlas:
            h, s = header(src, b"HKI2"), header(atlas, b"HKL1")
            start = atlas.tell()
            for group, batch in zip(groups(h["models"]), s["batches"], strict=True):
                tile = manifest["tiles"][position]
                atlas.seek(start + batch[1])
                if (len(group) == 0 or
                    [[m[0], sum(d[1] for d in m[2])] for m in group] != batch[4]):
                    raise ValueError("Tile order or source mismatch")
                digest = tile[0]
                file_path = target / digest[:2] / (digest+".bin")
                header_bytes = file_path.read_bytes()[:PREFIX.size]
                if header_bytes[:4] != b"HTX1":
                    raise ValueError("Bad hashed web tile")
                slot = 0
                boxes = []
                for ident, box, parts in group:
                    boxes.append([ident, box, slot, len(parts)])
                    slot += len(parts)
                if len(tile) == 6:
                    tile.append(boxes)
                else:
                    tile[6:]=[boxes]
                names.update(m[0] for m in group)
                atlas.seek(start + batch[1] + sum(n for _, n in batch[4]) * 12 + batch[2])
                position += 1
    if position != len(manifest["tiles"]) or len(names) != manifest["models"]:
        raise ValueError("Incomplete per-building index")
    index_path.write_text(json.dumps(manifest, ensure_ascii=False, allow_nan=False,
                                     separators=(",", ":")), encoding="utf-8")
    print("Indexed bounds for", len(names), "unique government buildings in", position, "web tiles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=BASE)
    parser.add_argument("--out", type=Path, default=SITE / "buildings" / "data")
    parser.add_argument("--jobs", type=int, default=4, choices=range(1, 9))
    parser.add_argument("--enrich-bounds", action="store_true",
                        help="Add all per-building bounds to an existing verified web build")
    args = parser.parse_args()
    if args.enrich_bounds:
        enrich(args.source, args.out)
    else:
        build(args.source, args.out, args.jobs)
