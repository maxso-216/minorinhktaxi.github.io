"""Retrieve only the selected building portions of public LandsD ZIP archives."""
import argparse
import http.client
import json
import os
import re
import shutil
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from island_catalog import CACHE, select, url_for

BLOCK=64*1024**2


def meta_for(sheet):
    return json.loads((CACHE/"catalog"/(sheet+".json")).read_text())


def archive_for(sheet):
    complete=CACHE/f"indiv_{sheet}.GLTF.zip"
    finished=CACHE/f"{sheet}.models"
    if complete.is_file():
        return complete
    if finished.is_file():
        return finished
    return None


def fetch_part(url,rec,f,lo,hi):
    failures=0
    while lo<hi:
        try:
            if shutil.disk_usage(CACHE).free < 1024**3 + min(BLOCK,hi-lo):
                raise RuntimeError("Need at least one GiB of spare disk space after the next block")
            end=min(lo+BLOCK,hi)
            # Some large objects need an open-ended resume across the 2 GiB boundary.
            use_resume=end >= (1<<31)
            if use_resume:
                end=hi
            request_range=f"bytes={lo}-" if use_resume else f"bytes={lo}-{end-1}"
            req=urllib.request.Request(url,headers={"Range":request_range})
            with urllib.request.urlopen(req,timeout=125) as resp:
                if resp.status!=206:
                    raise ValueError("Expected a byte-range response")
                pos,stop,total=map(int,re.findall(r"\d+",resp.headers["Content-Range"]))
                if (lo,rec["total"]-1 if use_resume else end-1,rec["total"])!=(pos,stop,total):
                    raise ValueError("Mismatched range or archive revision")
                f.seek(lo)
                while lo<end and (block:=resp.read(min(end-lo,1024**2))):
                    f.write(block)
                    lo+=len(block)
                if end!=lo:
                    raise IOError("Short read")
                f.flush()
                os.fsync(f.fileno())
            failures=0
            print(time.strftime("%H:%M:%S"),rec["sheet"],round(lo/1e6),"/",round(hi/1e6),"MB",flush=True)
            time.sleep(1)
        except (OSError,http.client.HTTPException) as exc:
            failures+=1
            if failures>5 or getattr(exc,"code",0) in (400,401,403,404,429):
                raise
            time.sleep(min(90,failures*12))


def prepare(sheet,info):
    rec=meta_for(sheet)
    if not rec["ids"] or archive_for(sheet):
        return
    if rec["revision"]!=info["revision"]:
        raise ValueError("Stale record for "+sheet)
    url=url_for(sheet,info)
    source=CACHE/(sheet+".directory")
    temp=CACHE/(sheet+".ranges")
    if not source.exists() and not rec["tail"]:
        # The catalogue was made with a complete local ZIP which has since
        # been moved. Recreate the small directory file for sparse download.
        from island_catalog import inspect, coastline, WATERFRONT
        updated=inspect(sheet,info,coastline().buffer(WATERFRONT))
        if updated["ids"]!=rec["ids"] or updated["total"]!=rec["total"]:
            raise ValueError("Source revision changed for "+sheet)
        rec=updated
        (CACHE/"catalog"/(sheet+".json")).write_text(json.dumps(rec,separators=(",",":")))
    if source.stat().st_size!=rec["total"]:
        raise ValueError("Missing archive directory")
    with temp.open("r+b" if temp.exists() else "w+b") as f:
        f.seek(0,2)
        # An unclean shutdown can leave a page-aligned length with zero-filled
        # bytes beyond the last completed write. Re-read the last block when
        # resuming instead of trusting the length of a partial file.
        resume=max(0,f.tell()-BLOCK)
        for lo,hi in rec["intervals"]:
            if resume>=hi:continue
            fetch_part(url,rec,f,max(lo,resume),hi)
        with source.open("rb") as directory:
            directory.seek(rec["tail"])
            f.seek(rec["tail"])
            shutil.copyfileobj(directory,f)
        f.truncate(rec["total"])
        f.flush()
        os.fsync(f.fileno())
    with zipfile.ZipFile(temp) as z:
        for code in rec["ids"]:
            folder=f"BUILDING/{code}/{code}"
            json.loads(z.read(folder+".gltf"))
    temp.replace(CACHE/(sheet+".models"))
    print(time.strftime("%H:%M:%S"),"Ready",sheet,len(rec["ids"]),flush=True)


def collect(names,workers=1):
    entries=select()
    queue=[(name,info) for name,info in entries.items() if name in names and not archive_for(name)]
    def run(task):
        name,info=task
        try:
            prepare(name,info)
        except Exception as e:
            print("FAILED",name,type(e).__name__,str(e)[:120],flush=True)
            if getattr(e,"code",0) in (401,403,429) or isinstance(e,RuntimeError):
                raise
            return name
    with ThreadPoolExecutor(max_workers=workers) as pool:
        missed=[s for s in pool.map(run,queue) if s]
    print("Missing",missed,flush=True)
    return missed


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("sheets",nargs="*")
    ap.add_argument("--jobs",type=int,default=1,choices=[1,2,3])
    ap.add_argument("--remaining",action="store_true",help="Fetch all indexed island buildings not already in the cache")
    args=ap.parse_args()
    names=set(args.sheets)
    if args.remaining:
        names.update(p.stem for p in (CACHE/"catalog").glob("*.json"))
    if not names:ap.error("Specify sheet names or --remaining")
    raise SystemExit(bool(collect(names,args.jobs)))
