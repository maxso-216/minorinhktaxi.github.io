"""Batch the exact government triangles for fast loading outside street range.

Each 120 m square normally costs one draw and one texture. Near the taxi,
individual models can be swapped for their full-resolution counterparts
without rendering both at once. The source .hki files remain independent.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import io
import json
import os
from pathlib import Path
import struct
import tempfile

import numpy as np
from PIL import Image

BASE = Path(__file__).resolve().parents[1] / "addon" / "island"
SOURCE = BASE / "packs"
OUT = BASE / "skyline"
CELL, SLOT, GUTTER, COLS = 120, 96, 4, 16
VERTEX = np.dtype([("xyz", "<u2", 3), ("slot", "<u2"), ("uv", "<f2", 2)])
MAGIC = b"HKL1"
assert VERTEX.itemsize == 12


def header(stream, signature):
    mark, n = struct.unpack("<4sI", stream.read(8))
    if mark != signature or n > 32 << 20:
        raise ValueError(f"Bad header in {stream.name}")
    return json.loads(stream.read(n))


def current_format(path):
    with path.open("rb") as f:
        return header(f, b"HKI2").get("materialVersion") == 2


def groups(models):
    cells = defaultdict(list)
    for code, bounds, parts in models:
        x = (bounds[0]+bounds[3])*.5
        z = (bounds[2]+bounds[5])*.5
        cells[x//CELL, z//CELL].append((code, bounds, parts))
    for cell in sorted(cells):
        members = []
        slots = vertices = 0
        for model in cells[cell]:
            n = sum(part[1] for part in model[2])
            if members and (slots+len(model[2]) > COLS**2 or vertices+n > 520000):
                yield members
                members = []
                slots = vertices = 0
            if len(model[2]) > COLS**2:
                # Some individual building models have hundreds of facade
                # photographs. Keep the primitive order across atlas pages.
                code, bounds, parts = model
                for first in range(0, len(parts), COLS**2):
                    yield [(code, bounds, parts[first:first+COLS**2])]
                continue
            members.append(model)
            slots += len(model[2])
            vertices += n
        if members:
            yield members


def encode_group(src, base, members, dst):
    boxes = np.asarray([b for _, b, _ in members])
    lower, upper = boxes[:, :3].min(0), boxes[:, 3:].max(0)
    scale = 65535.0 / np.maximum(upper-lower, .001)
    count = sum(len(parts) for _, _, parts in members)
    cols, rows = min(COLS, count), (count+COLS-1)//COLS
    alpha = any(part[2] & 2 for _, _, parts in members for part in parts)
    mode = "RGBA" if alpha else "RGB"
    atlas = Image.new(mode, (SLOT*cols, SLOT*rows), (124, 133, 142))
    slot = 0
    start = dst.tell()
    ranges = []
    for code, _, parts in members:
        size = 0
        for offset, n, flags, high, mid, low in parts:
            tiled = flags & 1
            src.seek(base+offset)
            points = np.frombuffer(src.read(n*12), dtype="<f4").reshape(n, 3)
            raw = src.read(n*(8 if tiled else 4))
            uv = np.frombuffer(raw, dtype="<f4" if tiled else "<u2").reshape(n, 2)
            if tiled:
                # Integer repeats do not affect sampling. Keep half-float
                # coordinates close to zero on each triangle for precision.
                uv = uv.reshape(-1,3,2)
                uv = (uv - np.floor(uv[:, :1])).reshape(n, 2)
            else:
                uv = uv / np.float32(65535)
            mesh = np.empty(n, dtype=VERTEX)
            mesh["xyz"] = np.rint((points-lower)*scale).clip(0,65535)
            mesh["slot"] = slot
            mesh["uv"] = uv
            if not np.isfinite(mesh["uv"]).all():
                raise ValueError(f"Invalid texture coordinates on {code}")
            dst.write(mesh.tobytes())
            src.seek(high+mid, 1)
            with Image.open(io.BytesIO(src.read(low))) as img:
                inner = SLOT-2*GUTTER
                rgb = np.asarray(img.convert(mode).resize((inner,inner), Image.Resampling.LANCZOS))
                padded = np.pad(rgb, ((GUTTER,GUTTER),(GUTTER,GUTTER),(0,0)), mode="wrap")
                atlas.paste(Image.fromarray(padded), (slot%COLS*SLOT, slot//COLS*SLOT))
            size += n
            slot += 1
        ranges.append([code, size])
    picture = dst.tell()
    if alpha:
        atlas.save(dst, "WEBP", quality=84, method=3)
    else:
        atlas.save(dst, "JPEG", quality=85, optimize=False)
    return [np.r_[lower,upper].tolist(), start, dst.tell()-picture, slot, ranges, int(alpha)]


def build(path):
    target = OUT/path.with_suffix(".hkl").name
    temp = target.with_suffix(".writing")
    with path.open("rb") as src, tempfile.TemporaryFile(dir=OUT) as raw:
        data = header(src, b"HKI2")
        base = src.tell()
        batches = [encode_group(src, base, g, raw) for g in groups(data["models"])]
        info = {k:data[k] for k in ("sheet","reference","revision","source")}
        info.update(bytes=os.fstat(src.fileno()).st_size, batches=batches)
        index = json.dumps(info, separators=(",",":"), ensure_ascii=False, allow_nan=False).encode()
        with temp.open("wb") as f:
            f.write(struct.pack("<4sI", MAGIC, len(index)))
            f.write(index)
            raw.seek(0)
            while block := raw.read(1 << 20):
                f.write(block)
            f.flush()
            os.fsync(f.fileno())
    temp.replace(target)
    print("Batched", path.stem, len(data["models"]), "models into",len(batches),"groups",flush=True)


def verify(path, deep=False):
    with path.open("rb") as src:
        h = header(src,b"HKI2")
    expected = {name:[q[1] for q in draws] for name,_,draws in h["models"]}
    actual = defaultdict(int)
    target = OUT/path.with_suffix(".hkl").name
    with target.open("rb") as stream:
        packed = header(stream,MAGIC)
        if (packed["bytes"] != path.stat().st_size or
                any(packed[k] != h[k] for k in ("sheet","revision","reference"))):
            raise ValueError(f"Outdated data in {target.name}")
        base = stream.tell()
        next_offset = 0
        for box, offset, image, slots, ranges, alpha in packed["batches"]:
            if offset != next_offset or not 0 < slots <= COLS*COLS or len(box) != 6:
                raise ValueError(f"Bad group in {target.name}")
            total = 0
            counts = []
            for key, n in ranges:
                if key not in expected or n%3 or n <= 0:
                    raise ValueError(f"Invalid model record {key}")
                remaining = n
                while remaining > 0 and actual[key] < len(expected[key]):
                    piece = expected[key][actual[key]]
                    counts.append(piece)
                    remaining -= piece
                    actual[key] += 1
                if remaining != 0:
                    raise ValueError(f"Broken material boundary on {key}")
                total += n
            if slots != len(counts):
                raise ValueError(f"Missing materials in {target.name}")
            next_offset += total*VERTEX.itemsize + image
            if deep:
                mesh = np.fromfile(stream, VERTEX, count=total)
                if (len(mesh)!=total or not np.array_equal(np.bincount(mesh["slot"]), counts)
                        or not np.isfinite(mesh["uv"]).all()):
                    raise ValueError(f"Bad vertex stream in {target.name}")
                size = SLOT*min(COLS,slots), SLOT*((slots+COLS-1)//COLS)
                with Image.open(io.BytesIO(stream.read(image))) as atlas:
                    if atlas.size!=size or atlas.format!=("WEBP" if alpha else "JPEG"):
                        raise ValueError(f"Bad atlas in {target.name}")
                    atlas.load()
        if base+next_offset != target.stat().st_size or actual!={k:len(v) for k,v in expected.items()}:
            raise ValueError(f"Coverage mismatch in {target.name}")
    return len(actual),len(packed["batches"]),target.stat().st_size


def process(files, *, verify_only=False, deep=False, replace=False):
    OUT.mkdir(parents=True, exist_ok=True)
    totals = np.zeros(3, dtype="i8")
    for path in files:
        target = OUT/path.with_suffix(".hkl").name
        needed = replace or not target.exists() or target.stat().st_mtime_ns < path.stat().st_mtime_ns
        if not needed:
            try:
                totals += verify(path,deep)
                continue
            except (OSError, ValueError, KeyError, TypeError, struct.error):
                if verify_only:
                    raise
        if verify_only:
            raise ValueError(f"Missing or stale skyline for {path.name}")
        build(path)
        totals += verify(path,deep)
    print(f"Skyline verified {totals[0]:,} models in {totals[1]:,} batches, {totals[2]/1e6:.1f} MB",flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("sheets", nargs="*")
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--deep", action="store_true")
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    paths = [SOURCE/(k+".hki") for k in args.sheets] or sorted(SOURCE.glob("*.hki"))
    if not args.sheets and not args.verify_only:
        paths = [p for p in paths if current_format(p)]
    process(paths, verify_only=args.verify_only, deep=args.deep, replace=args.replace)
