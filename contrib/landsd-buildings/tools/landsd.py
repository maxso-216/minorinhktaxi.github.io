"""Read the official Lands Department index of individualised models.

URLs come from the official CSDI feature index. Requests are sequential, bounded
and resumable. The local index is never shared with the host game.
"""
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "island"
INDEX = CACHE / "index.json"
SERVICE = "https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1671676915450_88604/FeatureServer/0/query"
REGION = (828000,804000,847500,819200)


def sheet_index(refresh=False):
    CACHE.mkdir(parents=True,exist_ok=True)
    if refresh or not INDEX.exists():
        query=urllib.parse.urlencode(dict(geometry=",".join(map(str,REGION)),geometryType="esriGeometryEnvelope",
                                           inSR=2326,outSR=2326,outFields="*",f="json"))
        with urllib.request.urlopen(SERVICE+"?"+query,timeout=90) as response:
            result=json.load(response)
        if not result.get("features") or result.get("exceededTransferLimit"):
            raise ValueError("Incomplete map index")
        sheets={}
        for row in result["features"]:
            attrs=row["attributes"]
            xs,ys=zip(*row["geometry"]["rings"][0])
            name=attrs["SHEETNO"]
            if not re.fullmatch(r"\d+-(NW|NE|SE|SW)-\d+[A-D]",name):
                continue
            sheets[name]=dict(bounds=list(map(round,(min(xs),min(ys),max(xs),max(ys)))),
                              revision=attrs["REVISIONDATE"],url=attrs.get("Format_glTF"))
        INDEX.write_text(json.dumps(sheets))
    return json.loads(INDEX.read_text())
