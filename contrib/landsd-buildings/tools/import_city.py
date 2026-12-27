"""Decode positions, materials and texture coordinates from Lands Department glTF models."""
from pathlib import Path
import io

import numpy as np
from PIL import Image

ORIGIN = (836750, 820400)
Image.MAX_IMAGE_PIXELS = 300_000_000


def read_array(doc, binary, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = view.get("byteStride", np.dtype(dtype).itemsize * width)
    return np.ndarray((a["count"], width), dtype, binary, offset, (stride, np.dtype(dtype).itemsize))


def clean_uv(pos, coords, source):
    """Repair only impossible source coordinates, leaving legitimate repeats intact.

    A handful of the survey's railing faces contain finite float values around
    10**38. Reuse their own image with a planar mapping on the affected faces.
    """
    valid = np.isfinite(coords) & (np.abs(coords) <= 10000)
    if valid.all():
        return coords
    broken = np.flatnonzero(~valid.reshape(-1, 6).all(1))
    uv = coords.astype("<f4", copy=True).reshape(-1, 3, 2)
    triangles = pos.reshape(-1, 3, 3)
    for index in broken:
        xyz = triangles[index]
        norm = np.cross(xyz[1] - xyz[0], xyz[2] - xyz[0])
        axis = int(np.argmax(np.abs(norm)))
        plane = xyz[:, [(2, 0, 0)[axis], (1, 2, 1)[axis]]]
        mapped = (plane - plane.min(0)) / np.maximum(np.ptp(plane, axis=0), .001)
        mapped[:, 1] = 1 - mapped[:, 1]
        uv[index] = mapped
    print("Remapped", len(broken), "invalid UV triangles in", Path(source).stem, flush=True)
    return uv.reshape(-1, 2)


def image_data(z, path, uri):
    """Read a relative image URI, accepting a case-only mismatch in source ZIPs."""
    if not isinstance(uri, str) or not uri or uri.startswith(("/", "\\")):
        raise ValueError(f"Unsafe image URI in {path}")
    parts = uri.replace("\\", "/").split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError(f"Unsafe image URI in {path}")
    target = path.rsplit("/",1)[0]+"/"+uri
    try:
        return z.read(target)
    except KeyError:
        # This official archive stores one referenced .png as .PNG. Some
        # unpackers resolve it on case-insensitive systems, ZIP readers do not.
        actual = {member.casefold():member for member in z.namelist()}
        found = actual.get(target.casefold())
        if not found or found.rsplit("/",1)[0] != path.rsplit("/",1)[0]:
            raise ValueError(f"Missing source photograph {target}")
        print("Resolved source-image case difference",target,"as",found,flush=True)
        return z.read(found)


def parts(z, path, doc):
    folder = path.rsplit("/", 1)[0] + "/"
    binary = z.read(folder + doc["buffers"][0]["uri"])
    root = doc["nodes"][0]
    matrix = np.array(root["matrix"]).reshape(4, 4).T
    matrix[:3, 3] += [-ORIGIN[0], 0, ORIGIN[1]]
    for node in doc["nodes"]:
        if "mesh" not in node:
            continue
        if node is not root and any(k in node for k in ("matrix","rotation","translation","scale")):
            raise ValueError(f"Nested transform in {path}")
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            assert p.get("mode", 4) == 4
            pos = read_array(doc, binary, p["attributes"]["POSITION"])
            pos = (pos @ matrix[:3, :3].T + matrix[:3, 3]).astype("<f4")
            ids = read_array(doc, binary, p["indices"]).ravel() if "indices" in p else slice(None)
            pos = pos[ids]
            mat = doc["materials"][p["material"]]["pbrMetallicRoughness"] if "material" in p else {}
            if "baseColorTexture" in mat:
                uv = read_array(doc, binary, p["attributes"]["TEXCOORD_0"])[ids]
                uv = clean_uv(pos, uv, path)
                source = doc["textures"][mat["baseColorTexture"]["index"]]["source"]
                image = Image.open(io.BytesIO(image_data(z,path,doc["images"][source]["uri"])))
            else:
                # A few government primitives have vertex colours instead of a
                # JPEG. Store a small palette with one coordinate per face.
                factor = np.array(mat.get("baseColorFactor",[1,1,1,1])[:3])
                if "COLOR_0" in p["attributes"]:
                    color = read_array(doc,binary,p["attributes"]["COLOR_0"])[ids,:3]
                    if color.dtype.kind=="u":
                        color=color.astype(float)/np.iinfo(color.dtype).max
                    colors = color.reshape(-1,3,3).mean(axis=1)*factor
                else:
                    colors = np.broadcast_to(factor,(len(pos)//3,3))
                rgb = (np.clip(colors,0,1)**(1/2.2)*255).round().astype("uint8")
                palette,keys = np.unique(rgb,axis=0,return_inverse=True)
                side = int(np.ceil(np.sqrt(len(palette))))
                pixels=np.resize(palette,(side,side,3))
                image=Image.fromarray(pixels).resize((side*8,side*8),Image.Resampling.NEAREST)
                keys=keys.ravel().repeat(3)
                uv=(np.column_stack((keys%side,keys//side)).astype("<f4")+.5)/side
            yield pos, uv, image
