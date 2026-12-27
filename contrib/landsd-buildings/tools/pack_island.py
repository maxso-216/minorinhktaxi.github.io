"""Build one independently loadable .hki file for each covered map sheet.

All positions are still HK1980 grid metres. Referencing a nearby grid origin
keeps float precision at road level. Buildings
keep their source floor elevations and their original orientation.
"""
import argparse
import concurrent.futures
import os
import io
import json
import math
import struct
import tempfile
import zipfile

import numpy as np
from PIL import Image
from import_city import parts, ORIGIN
from island_fetch import archive_for, meta_for, CACHE
from landsd import ROOT

OUT=ROOT/"addon"/"island"/"packs"
REFERENCE=(836590,813466)
SIGNATURE=b"HKI2"
SIZES=(1536,544,192)
MATERIAL_VERSION=2


def pack_photo(f,img,alpha):
    offsets=[]
    for limit,quality in zip(SIZES,(90,84,77)):
        img.thumbnail((limit,limit),Image.Resampling.LANCZOS)
        start=f.tell()
        if alpha:
            img.convert("RGBA").save(f,format="PNG",compress_level=3)
        else:
            img.convert("RGB").save(f,format="JPEG",quality=quality)
        offsets.append(f.tell()-start)
    return offsets


def pack_model(z,code,raw):
    name=f"BUILDING/{code}/{code}.gltf"
    doc=json.loads(z.read(name))
    minimum=np.array([np.inf]*3)
    maximum=-minimum
    draws=[]
    for xyz,uv,bitmap in parts(z,name,doc):
        xyz += [ORIGIN[0]-REFERENCE[0],0,REFERENCE[1]-ORIGIN[1]]
        if len(xyz)%3 or len(uv)!=len(xyz) or not np.isfinite(xyz).all() or not np.isfinite(uv).all():
            raise ValueError("Invalid geometry in "+code)
        minimum=np.minimum(minimum,xyz.min(0))
        maximum=np.maximum(maximum,xyz.max(0))
        offset=raw.tell()
        raw.write(xyz.astype("<f4",copy=False).tobytes())
        # Preserve texture coordinates outside the first repeat too.
        tiled=bool(uv.min() < -.0001 or uv.max() > 1.0001)
        if tiled:
            raw.write(uv.astype("<f4",copy=False).tobytes())
        else:
            raw.write((np.clip(uv,0,1)*65535).round().astype("<u2").tobytes())
        alpha="A" in bitmap.getbands() or "transparency" in bitmap.info
        flags=int(tiled) | (2 if alpha else 0)
        draws.append([offset,len(xyz),flags,*pack_photo(raw,bitmap,alpha)])
    if not draws:
        raise ValueError("Model missing triangles "+code)
    return [code,np.round(np.r_[minimum,maximum],3).tolist(),draws]


def build(sheet):
    archive=archive_for(sheet)
    if not archive:
        raise FileNotFoundError("Missing downloaded source for "+sheet)
    dest=OUT/(sheet+".hki")
    rec=meta_for(sheet)
    items=[]
    header={"sheet":sheet,"reference":REFERENCE,"bounds":rec["bounds"],"revision":rec["revision"],
            "materialVersion":MATERIAL_VERSION,
            "source":"3D Visualisation Map via CSDI Portal © Government of the Hong Kong Special Administrative Region, Lands Department and relevant organisations. All IP rights retained.",
            "models":items}
    with tempfile.TemporaryFile(dir=OUT) as raw:
        with zipfile.ZipFile(archive) as z:
            for code in rec["ids"]:
                items.append(pack_model(z,code,raw))
        js=json.dumps(header,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode()
        raw.seek(0)
        temp=dest.with_suffix(".writing")
        with temp.open("wb") as f:
            f.write(struct.pack("<4sI",SIGNATURE,len(js)))
            f.write(js)
            while block:=raw.read(1<<20):
                f.write(block)
            f.flush()
            os.fsync(f.fileno())
        temp.replace(dest)
    print("Built",sheet,len(items),"models",round(dest.stat().st_size/1e6,1),"MB",flush=True)
    return sheet


def verify_file(path,deep=False):
    with path.open("rb") as f:
        magic,size=struct.unpack("<4sI",f.read(8))
        assert magic==SIGNATURE and size<32<<20
        header=json.loads(f.read(size))
        assert header["sheet"]==path.stem
        assert tuple(header["reference"])==REFERENCE
        record=meta_for(path.stem)
        assert record["revision"]==header["revision"]
        assert record["ids"]==[r[0] for r in header["models"]]
        start=f.tell()
        triangles=0
        end=0
        for name,bounds,draws in header["models"]:
            assert draws and len(bounds)==6 and all(math.isfinite(x) for x in bounds)
            lo=np.full(3,np.inf)
            hi=-lo
            for offset,n,flags,*sizes in draws:
                assert offset==end and n>0 and n%3==0 and flags in (0,1,2,3)
                tiled=bool(flags&1)
                assert len(sizes)==3 and min(sizes)>0
                end+=n*(20 if tiled else 16)+sum(sizes)
                triangles+=n//3
                if deep:
                    assert f.tell()==start+offset
                    points=np.fromfile(f,dtype="<f4",count=n*3).reshape(-1,3)
                    assert np.isfinite(points).all()
                    lo=np.minimum(lo,points.min(0))
                    hi=np.maximum(hi,points.max(0))
                    if tiled:
                        uv=np.fromfile(f,dtype="<f4",count=n*2)
                        assert np.isfinite(uv).all() and np.max(np.abs(uv))<=10000
                    else:
                        f.seek(n*4,1)
                    for length,limit in zip(sizes,SIZES):
                        image=Image.open(io.BytesIO(f.read(length)))
                        assert image.format==("PNG" if flags&2 else "JPEG") and max(image.size)<=limit
                        image.load()
            if deep:
                assert np.allclose(np.r_[lo,hi],bounds,rtol=0,atol=.0006),name
        assert start+end==path.stat().st_size
    return {"sheet":path.stem,"buildings":len(header["models"]),"triangles":triangles,"bytes":start+end,
            "materialVersion":header.get("materialVersion",1),
            "bounds":header["bounds"],"revision":header["revision"]}


def inventory(deep=False):
    files=sorted(OUT.glob("*.hki"))
    sheets=[verify_file(path,deep) for path in files]
    expected=[rec for path in sorted((CACHE/"catalog").glob("*.json")) if (rec:=json.loads(path.read_text()))["ids"]]
    wanted={s["sheet"] for s in expected}
    missing=sorted(wanted-{q["sheet"] for q in sheets})
    result={"sheets":sheets,"missing":missing,"buildings":sum(q["buildings"] for q in sheets),
            "expected":sum(len(r["ids"]) for r in expected),"triangles":sum(q["triangles"] for q in sheets),
            "bytes":sum(q["bytes"] for q in sheets)}
    tmp=OUT.parent/"coverage.tmp"
    tmp.write_text(json.dumps(result,indent=2))
    tmp.replace(OUT.parent/"coverage.json")
    print("Verified",len(files),"sheets,",result["buildings"],"/",result["expected"],"buildings,",
          f"{result['triangles']:,} triangles,",round(result["bytes"]/1e9,3),"GB,",len(missing),"sheets pending",flush=True)
    return result


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("sheets",nargs="*",help="Default to all previously downloaded sheets")
    ap.add_argument("--deep",action="store_true",help="Read all geometry and decode every packed image")
    ap.add_argument("--verify-only",action="store_true")
    ap.add_argument("--replace",action="store_true")
    ap.add_argument("--jobs",type=int,default=2,choices=range(1,5))
    args=ap.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    failed=[]
    if not args.verify_only:
        choices=args.sheets or [p.stem for p in sorted((CACHE/"catalog").glob("*.json")) if archive_for(p.stem)]
        def needs_build(name):
            path=OUT/(name+".hki")
            if args.replace or not path.exists():
                return True
            try:
                if verify_file(path)["materialVersion"]!=MATERIAL_VERSION:
                    return True
            except (AssertionError,ValueError,KeyError,TypeError,struct.error):
                print("Rebuilding damaged or outdated pack",name,flush=True)
                return True
            return False
        pending=[n for n in choices if meta_for(n)["ids"] and needs_build(n)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
            running={pool.submit(build,k):k for k in pending}
            for task in concurrent.futures.as_completed(running):
                try:
                    task.result()
                except Exception as exc:
                    print("FAILED",running[task],repr(exc),flush=True)
                    failed.append(running[task])
    inventory(args.deep)
    if failed:
        raise SystemExit("Could not convert "+", ".join(failed))
