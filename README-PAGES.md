# Publishing the demo

The Pages build lives on the separate gh-pages branch. It includes the fork's
existing simulator and the on-demand Hong Kong government-building tiles.
main and the feat/landsd-buildings contribution branch are left unchanged.

The output covers Hong Kong Island and Ap Lei Chau. The 476 MB public data set
is only committed in this Pages branch, not in the feature pull-request patch.
All tiles are checked and decoded as part of the local build.

After pushing gh-pages, configure the fork's **Settings → Pages** to deploy
from branch gh-pages at /(root). The project URL will be
https://maxso-216.github.io/minorinhktaxi.github.io/

Open [Pok Fu Lam Road](https://maxso-216.github.io/minorinhktaxi.github.io/full.html?buildings=1#road=1071,13)
for a hillside start. Use F8 to compare the two building layers.
[Building notes](buildings/README.md) describe the ground fitting and tests.

The survey terms and attribution travel with the published pages in
buildings/CREDITS.md.

## Hong Kong Island roads

Both editions load the road fixes in `roads/`. Press **F6** during a drive
or [start with coordinates visible](./full.html?buildings=1&coords=1#road=5741,205).
For a road report, include the top readout in your screenshot. It shows the
current road ID and distance along it, map coordinates, height and heading.
Use the displayed `#road=ID,distance` at the end of the URL to revisit the spot.
Keep the minus sign for the reverse direction on a two-way road.

Press **F7** to compare the road surface, markings and flyover rendering.
Geometry and collision repairs remain active during the comparison.
Load [the original road layout](./full.html?roads=0) to disable those repairs too.
