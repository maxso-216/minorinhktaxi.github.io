"""Index the official model archive directories before requesting building data.

Uses one request at a time with pauses. ZIP central directories are much smaller
than terrain, water and vegetation imagery. Only government buildings on the
two islands covered by the game's road network are selected.
"""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import json
import math
import os
import re
import time
import urllib.request
import zipfile
import shapely
from landsd import CACHE, ROOT, sheet_index

# Ferry piers and buildings at the ends of wharves can stand well beyond the
# coastline polygon. Limit the buffer to the immediate harbour frontage.
WATERFRONT = 200

def coastline():
    coast=CACHE/"coast.geojson"
    if not coast.exists():
        import pyproj, osmium
        proj=pyproj.Transformer.from_crs(4326,2326,always_xy=True)
        lines=[]
        class Coast(osmium.SimpleHandler):
            def way(self,w):
                if w.tags.get("natural")!="coastline":
                    return
                coords=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
                if len(coords)>1:
                    lines.append(shapely.LineString(proj.itransform(coords)))
        Coast().apply_file(str(ROOT/".cache/hk.osm.pbf"),locations=True)
        polys=shapely.get_parts(shapely.polygonize(lines))
        islands=[g for g in polys if g.contains(shapely.Point(836800,815500)) or g.contains(shapely.Point(834000,810900))]
        assert len(islands)==2, "Check Hong Kong Island and Ap Lei Chau coastline coverage"
        coast.write_text(shapely.to_geojson(shapely.union_all(islands)))
    return shapely.from_geojson(coast.read_text())


def priority(key):
    x,y=key[1]["bounds"][:2]
    x+=375
    y+=300
    # Tunnel mouths, north shore and central districts first.
    return min(math.hypot(x-a,y-b)+penalty for a,b,penalty in [
        (836900,816100,0),(835800,815600,230),(837700,815700,440),
        (834200,816000,510),(832470,816600,1100),(840500,816000,1750),
        (833550,811650,2310),(842500,814000,2500)])


def select():
    sheets=sheet_index()
    island=coastline().buffer(WATERFRONT)
    shapely.prepare(island)
    return dict(sorted(((k,v) for k,v in sheets.items() if v["url"] and
                         island.intersects(shapely.box(*v["bounds"]))),key=priority))


def url_for(name,info):
    url=info["url"]
    if url.split("?")[0]!="https://download.map.gov.hk/api/3d-zip/GLTF/"+name+".zip":
        raise ValueError("Unexpected location for "+name)
    return url


def ranges(name,info,tail):
    """Fetch ZIP directory once. A sparse local file lets zipfile read offsets."""
    req=urllib.request.Request(url_for(name,info),headers={"Range":f"bytes=-{tail}"})
    with urllib.request.urlopen(req,timeout=90) as resp:
        if resp.status!=206:
            raise ValueError("Server does not support ZIP tail reads")
        a,b,size=map(int,re.findall(r"\d+",resp.headers["Content-Range"]))
        if b!=size-1 or size-a>tail:
            raise ValueError("Unexpected content range")
        block=resp.read()
        if len(block)!=size-a:
            raise IOError("Truncated ZIP central directory")
    return a,size,block


def summarize(archive,sea):
    with zipfile.ZipFile(archive) as z:
        records=sorted(z.infolist(), key=lambda i:i.header_offset)
        entries=[]
        model_ids=[]
        for i,record in enumerate(records):
            n=record.filename
            if not n.startswith("BUILDING/") or record.is_dir():
                continue
            mid=n.split("/")[1]
            match=re.match(r"B(\d{5})(\d{5})",mid)
            if match and not shapely.contains_xy(sea,800000+int(match[1]),800000+int(match[2])):
                continue
            if n.endswith(".gltf"):
                model_ids.append(mid)
            start=record.header_offset
            stop=records[i+1].header_offset if i+1<len(records) else z.start_dir
            if entries and entries[-1][1]+(4<<20)>=start:
                entries[-1][1]=stop
            else:
                entries.append([start,stop])
        return entries,sorted(set(model_ids))


def inspect(name,info,sea):
    full=CACHE/f"indiv_{name}.GLTF.zip"
    partial=CACHE/f"{name}.directory"
    if full.is_file():
        intervals,ids=summarize(full,sea)
        size=full.stat().st_size
        cut=0
    else:
        for tail in [256<<10,2<<20,12<<20]:
            cut,size,block=ranges(name,info,tail)
            with partial.open("wb") as f:
                f.seek(cut)
                f.write(block)
            try:
                intervals,ids=summarize(partial,sea)
                break
            except zipfile.BadZipFile:
                if tail==12<<20:raise
                time.sleep(2)
    return dict(sheet=name,bounds=info["bounds"],revision=info["revision"],total=size,tail=cut,intervals=intervals,ids=ids,
                bytes=sum(b-a for a,b in intervals))


def catalog(names=None,delay=2.75):
    sheets=select()
    print("Coastal coverage",len(sheets),"sheets",flush=True)
    sea=coastline().buffer(WATERFRONT)
    shapely.prepare(sea)
    dest=CACHE/"catalog"
    dest.mkdir(exist_ok=True)
    errors=[]
    for i,(name,details) in enumerate(sheets.items()):
        if names and name not in names:
            continue
        target=dest/(name+".json")
        if target.is_file() and json.loads(target.read_text())["revision"]==details["revision"]:
            continue
        for n in range(3):
            try:
                record=inspect(name,details,sea)
                tmp=target.with_suffix(".tmp")
                tmp.write_text(json.dumps(record,separators=(",",":")))
                tmp.replace(target)
                print(i+1,name,len(record["ids"]),round(record["bytes"]/1e6,1),"/",round(record["total"]/1e6,1),"MB",flush=True)
                break
            except (ValueError, OSError,zipfile.BadZipFile) as e:
                code=getattr(e,"code",None)
                print(name,type(e).__name__,code or "",str(e)[:80],flush=True)
                if code in (401,403,429):
                    raise
                if n==2 or code==404:
                    errors.append(name)
                    break
                time.sleep(8*(n+1))
        time.sleep(delay)
    print("Failed",errors,flush=True)
    return errors


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("sheets",nargs="*")
    args=parser.parse_args()
    raise SystemExit(bool(catalog(args.sheets)))
