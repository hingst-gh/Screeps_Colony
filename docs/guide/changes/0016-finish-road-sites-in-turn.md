# Change 16: remote road sites are finished one after another

## What was seen

On the first road into another room, one site stood at 177 of 300 for
more than 850 ticks and the one beside it at 0, while tiles nearer the
source were being built.

## Why

The hauler with the WORK part put each load into the road site
**nearest to where it stood**. It loads at the source, so the nearest
site was always one near the source. As each of those was finished a
new site was placed, again nearer to the source than the ones by the
room's edge. The edge sites would only have been built last of all.

## What changed

The hauler now picks the site **closest to done** first, measured as a
share of its cost, and the nearest among equals. A site that has been
started is finished before a fresh one is begun, which is the same rule
builders follow in the home room. The site by the room's edge lies on
the way home, so this costs no extra walking.

## Where to change it

`RemotePlan.nextSite` in `src/outposts/RemotePlan.ts`.

## Limits

- With only one hauler building and up to 3 sites open, a road still
  takes many trips: a load of 200 to 300 energy is about one plain tile.
- Not yet seen on the live server.
