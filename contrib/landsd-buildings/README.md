# Optional Lands Department buildings for the full edition

This local desktop prototype opens the published HK Taxi Simulator and draws Hong Kong Lands Department building models in the original street scene. The road network, driving controls, traffic and taxi jobs remain in the game. The fork’s Pages demo and desktop add-on share `addon/island/terrain.js` and `hills.bin`. Full installations blend government hillside elevations into the existing ground without changing driving heights. See the [web demo notes](../../buildings/README.md).

## Try one sheet near Gloucester Road

Run these commands from `contrib/landsd-buildings` on Linux with Python 3.11 or later. This example needs a Chromium download, the Hong Kong OSM extract and about 610 MB of government data for the tested sheet revision. Leave a few GB free. The first run can take several minutes.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
mkdir -p .cache
PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache" .venv/bin/python -m playwright install chromium
curl -fL https://download.geofabrik.de/asia/china/hong-kong-latest.osm.pbf -o .cache/hk.osm.pbf
.venv/bin/python tools/island_catalog.py 11-SW-10C
.venv/bin/python tools/island_fetch.py 11-SW-10C
.venv/bin/python tools/pack_island.py 11-SW-10C --deep
.venv/bin/python tools/pack_skyline.py 11-SW-10C --deep
.venv/bin/python tools/check_network_policy.py
.venv/bin/python tools/play_island.py --check --software --no-stream
```

For an interactive trial run `.venv/bin/python tools/play_island.py --no-stream`. Wait for **HK 3D**, keep **告士打道** selected and choose **出發**. Press **F8** or click **HK 3D** to switch views. Add `--software` for CPU rendering. The first area is preloaded by the hosted game. Stay nearby with `--no-stream`.

With the tested revision, this sheet produced 151 individual models and 32 skyline batches. A partial installation only hides generated scenery with an overlapping survey model. Other scenery remains visible. The test checks that government triangles produce visible pixels, the native speed display responds to acceleration, and switching the layer works.

## Complete Island build

The full project covers Hong Kong Island, Ap Lei Chau and a 200 m coastal buffer for piers. This optional step is large. The tested data needed roughly 46 GiB for cached sources and 8.33 GB for the resulting building and skyline files. Allow extra space for intermediate files. Sparse files under `.cache/island` may have much larger apparent sizes. Keep all generated data local.

```sh
.venv/bin/python tools/island_catalog.py
.venv/bin/python tools/island_fetch.py --remaining --jobs 3
.venv/bin/python tools/pack_island.py --jobs 3 --deep
.venv/bin/python tools/pack_skyline.py --deep
.venv/bin/python tools/build_area.py
.venv/bin/python tools/check_starts.py
.venv/bin/python tools/play_island.py --check --job
```

`build_area.py` checks the installed sheet set and writes a local coastline manifest. With this file, ordinary generated building visuals inside the survey area are removed even where a survey building has no exact counterpart. Use `--keep-unmatched` to retain the overlap test. Native interactive buildings are preserved. The simulator still determines collisions, which can differ from the survey walls. Some malformed survey texture coordinates are remapped per face.

## Network and compatibility

The launcher first opens the [published full edition](https://minorinhktaxi.github.io/full.html) in a temporary Chromium profile. It blocks service workers and WebSockets and disconnects the browser before attaching any local layer code or selected files. No local server is required. With `--no-stream` the game receives no further network reads. Omit the flag for longer journeys or passenger jobs.

In streaming mode a separate request client reads only exact public map and asset paths listed in the upstream repository tree. It forwards no page headers, cookies, query or body, and rejects redirects. The size and Git blob ID must match the directory listing. The site can observe requests for the public tiles needed during a drive. A local list of public file metadata is cached for up to six hours. The integration currently depends on the published full edition's tile, camera and renderer interfaces. Future builds may change these interfaces.

## Attribution and data terms

The [3D Visualisation Map (Individualised Models)](https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1671676915450_88604/FeatureServer/0) is supplied by the Government of the Hong Kong Special Administrative Region, Lands Department via the [CSDI Portal](https://portal.csdi.gov.hk/). The Government and relevant organisations retain all intellectual property rights in the source data and copies. Review the [CSDI terms](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC) and applicable dataset terms before distributing any data or derived packs. This project has no government endorsement.

The coastline is derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), supplied by [Geofabrik](https://download.geofabrik.de/asia/china/hong-kong.html) under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). The scripts download the sources locally. The Pages branch includes derived survey tiles under `buildings/data` and derived terrain heights in `addon/island/hills.bin`.
