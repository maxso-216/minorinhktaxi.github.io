"""Enable survey-only scenery after validating the complete local selection.

The single-sheet setup uses the overlap test. Only enable the full coastline
once every selected model is available. Generated files stay in the local tree.
"""
import json

import shapely

from island_catalog import WATERFRONT, coastline, select
from island_fetch import meta_for
from landsd import INDEX
from pack_island import REFERENCE, inventory, MATERIAL_VERSION, OUT


def main():
    if not INDEX.is_file():
        raise SystemExit("Create the official index with tools/island_catalog.py first.")
    selected = select()
    missing = [k for k in selected if not (INDEX.parent/"catalog"/(k+".json")).is_file()]
    if missing:
        raise SystemExit(f"Still missing {len(missing)} source directories. Keeping the overlap test.")
    wanted = {k:meta_for(k) for k in selected}
    report = inventory()
    files = {f["sheet"]:f["bytes"] for f in report["sheets"]}
    if (report["missing"] or report["buildings"] != report["expected"] or
            set(files) != {k for k,rec in wanted.items() if rec["ids"]} or
            any(rec["revision"]!=selected[k]["revision"] for k,rec in wanted.items()) or
            any(s["materialVersion"]!=MATERIAL_VERSION for s in report["sheets"])):
        raise SystemExit("Incomplete or outdated survey. Keeping the overlap test.")
    scale = 4
    rings = []
    for polygon in shapely.get_parts(coastline().buffer(WATERFRONT).simplify(.5)):
        for ring in [polygon.exterior,*polygon.interiors]:
            points=[]
            for x,y in ring.coords:
                points.extend([round((x-REFERENCE[0])*scale), round((REFERENCE[1]-y)*scale)])
            rings.append(points)
    result = {
        "source":"Coastline © OpenStreetMap contributors (ODbL), buffered in HK1980 Grid",
        "reference":REFERENCE, "shoreBufferMetres":WATERFRONT, "scale":scale,
        "expected":report["expected"], "sheets":files, "rings":rings,
    }
    dest = OUT.parent/"area.json"
    tmp = dest.with_suffix(".creating")
    tmp.write_text(json.dumps(result,separators=(",",":")))
    tmp.replace(dest)
    print("Survey boundary ready for",result["expected"],"models.")


if __name__=="__main__":
    main()
