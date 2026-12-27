# HK 3D building demo

The **HK Taxi Simulator** menu now opens the existing fork's jobs or free-drive
modes with the Lands Department building layer enabled. The tower, passenger
jobs, traffic, street tiles, taxi driving controls and collisions continue to
come from the simulator already in this fork. The added layer changes the
building visuals and displays the CSDI attribution beside the driving controls.

Use the **HK 3D** button to switch to the original building visuals. Press
**F8** on a keyboard. The simulator stays playable while the next survey tiles
download. Only tiles near the camera load, and nearby tiles get clearer façade
photographs. A map-data request failure keeps the original buildings.

The complete local build has 22,048 individual surveyed models, 16,193,212
triangles and 2,927 independently loadable web tiles. Those tiles occupy about
476 MB. The initial browser view fetches a small index and the few nearby
geometry tiles it needs. Higher-resolution material tiles load as the taxi
approaches. No local server, file picker or add-on installation is needed.

## Hillside terrain

The demo uses a 4.34 MB file of elevations from the Lands Department
TERRAIN(TB) meshes on the same 190 sheets as the buildings. The renderer
refines the existing ground near buildings with two-metre samples. It
fades changes out near walking routes and pavements. Surface adjustments
are limited to a three-metre rise. No foundation walls are generated.

Road geometry, vehicle heights, collisions, survey buildings and openings
retain their original positions. The terrain adjustment is visual only.
Some steep slopes, tunnels and elevated structures can still have gaps
or clipping. F8 restores the original scenery and terrain. If the terrain
file is unavailable the game keeps its native ground.

For a hillside view, open [Pok Fu Lam Road](../full.html?buildings=1#road=1071,13),
start driving and drag the camera to look toward the uphill pavement.

## Attribution

The buildings, terrain and photographs come from the HKSAR Government, Lands Department,
via CSDI. The Government and relevant organisations retain all IP rights in
the data and copies. The boundary comes from OpenStreetMap. See
[survey credits and conditions](CREDITS.md) before redistributing the page
or its data.

## Web data files

The data index describes the survey, the 2,927 groups, every model's bounding
box and each static mesh path. The coast file holds the projected coastal
rings. Each hex-addressed binary file combines a gzip-compressed indexed
survey mesh with its low-resolution texture atlas. Its paired WebP file holds
its higher-resolution façade atlas. The browser uses WebGL 2 and requests only
files hosted beneath this page's own origin.

## Rebuilding

From the project checkout, install the dependencies listed under the
landsd-buildings requirements file, build the verified .hki and .hkl files,
and generate the complete area.json as described by the contribution README.
Then run

    .venv/bin/python contrib/landsd-buildings/tools/pack_web.py --jobs 4

The destination directory must be new. Use `--out` to build a separate
copy when the current demo data is present.

To rebuild the terrain after packing buildings, use the catalogue cache
containing the matching .models and full survey archives. The downloader
checks the ZIP entries against their CRCs and skips photographs. Run from
the Pages checkout with Node.js 20 or later and Python installed.

    python3 contrib/landsd-buildings/tools/fetch_terrain.py ../.cache/island
    node contrib/landsd-buildings/tools/pack_terrain.cjs ../.cache/island/terrain

The renderer reads the resulting hills.bin from the desktop add-on directory.
For the offline checks,
use Node.js and Playwright with Chromium installed.

    node contrib/landsd-buildings/tools/check_terrain.cjs
    .venv/bin/python contrib/landsd-buildings/tools/check_pages.py --hillside
    .venv/bin/python contrib/landsd-buildings/tools/check_pages.py

The packer validates the 3D source, keeps triangle and material order, and
decodes every generated atlas again before publishing the web build.
