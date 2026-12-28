# 0210 Siege: a gap two tiles wide before the squad goes through

## Why

Against our own level 5 room the squad breaks the first wall and then
goes home, because the next target lies 19 tiles in and the walk
through a one-tile gap is a walk in single file. In file only two
healers stand beside the creep that is hit. As a block three do, and
that walk could be healed. A block cannot pass a gap one tile wide.

## What changed

When a wall has fallen, the walk on cannot be healed in file but could
be as a block, the squad now breaks the wall right beside the gap
first. Once two tiles side by side are open (`SIEGE_GAP_WIDTH`) it goes
through two abreast and walks on.

The defender builds walls back. If the first tile is back by the time
the second falls, that one is broken again; it is the cheapest of the
candidates. After six walls broken in one fight (`SIEGE_WIDEN_BREAKS`)
this is given up and the squad goes home whole, as before.

The earlier checks stay: where even a block cannot heal the walk,
nobody goes through.

Nothing changes at home. The squad is the same, asked for at the same
lowest priority; widening costs working time at the wall, not energy.

## Checked

A new test in the simulated world with two fed towers: the squad
breaks one wall tile, says the gap is too narrow, breaks the tile
beside it, goes through, destroys towers and spawn and loses nobody.
Without the change it goes home after the first tile. A unit test
covers the choice of what to break.

## Not known yet

Whether it wins the practice match. There the defender rebuilds the
gap within a few ticks and the walls have three times the hits of the
test's. And whether two abreast is enough for the squad to stay
together on the walk; three would cost another wall.
