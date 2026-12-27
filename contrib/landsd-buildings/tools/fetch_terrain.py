"""Read only Lands Department terrain positions/indices, using cached ZIP directories."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import struct
import time
import urllib.request
import zipfile
import zlib


def extract(archive, item, url):
    # The sparse .models files contain the ZIP directory and selected buildings.
    # Fetch the single compressed member with its local header. Skip photographs.
    if not archive.name.endswith('.models'):
        with zipfile.ZipFile(archive) as z:
            return z.read(item)
    start = item.header_offset
    stop = min(start+item.compress_size+512, archive.stat().st_size-1)
    request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{stop}"})
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 206:
            raise ValueError("Expected partial response")
        match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers['Content-Range'])
        if not match or tuple(map(int, match.groups())) != (start,stop,archive.stat().st_size):
            raise ValueError("Unexpected range or revision")
        header = response.read(30)
        if header[:4] != b"PK\x03\x04":
            raise ValueError("Missing local header")
        name, extra = struct.unpack_from("<HH",header,26)
        if response.read(name).decode() != item.filename:
            raise ValueError("Unexpected ZIP member")
        response.read(extra)
        raw = response.read(item.compress_size)
    blob = zlib.decompress(raw,-15) if item.compress_type == zipfile.ZIP_DEFLATED else raw
    if len(blob) != item.file_size or zlib.crc32(blob) != item.CRC:
        raise ValueError("Bad terrain data")
    return blob


def fetch(root, index, sheet):
    url = index[sheet]['url']
    if url.split('?')[0] != 'https://download.map.gov.hk/api/3d-zip/GLTF/'+sheet+'.zip':
        raise ValueError("Unexpected terrain source")
    archive = root/f'indiv_{sheet}.GLTF.zip'
    if not archive.exists():
        archive = root/f'{sheet}.models'
    with zipfile.ZipFile(archive) as z:
        members = [i for i in z.infolist() if i.filename.startswith('TERRAIN(TB)/')
                   and i.filename.endswith(('.bin','.gltf'))]
    if len(members)!=2:
        raise ValueError("Missing terrain pair")
    for item in members:
        path = root/'terrain'/(sheet+Path(item.filename).suffix)
        if path.exists() and zlib.crc32(path.read_bytes()) == item.CRC:
            continue
        blob = extract(archive,item,url)
        path.write_bytes(blob)
        time.sleep(.25)


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path,help="Island catalogue and archive directory")
    parser.add_argument('sheets',nargs='*')
    args=parser.parse_args()
    root=args.cache
    index=json.loads((root/'index.json').read_text())
    (root/'terrain').mkdir(exist_ok=True)
    sheets=args.sheets or sorted({p.stem for p in root.glob('*.models')} |
                                  {p.name[6:-9] for p in root.glob('indiv_*.GLTF.zip')})
    def process(sheet):
        try:
            fetch(root,index,sheet)
            print('OK',sheet,flush=True)
            return True
        except Exception as exc:
            print('FAILED',sheet,str(exc)[:100],flush=True)
            return False
    with ThreadPoolExecutor(max_workers=3) as pool:
        raise SystemExit(sum(pool.map(process,sheets)) != len(sheets))
