# Change 68: idle creeps keep off roads, passages and spawn tiles

## What it does

A creep of ours that has stood still for 3 ticks on a tile others need
steps off it by itself. Those tiles (`src/movement/Lanes.ts`) are:

- a road;
- a passage: a tile that cuts the open ground around it in two when
  taken, such as a corridor one tile wide or a gate in a wall;
- a tile beside one of our spawns;
- the two rows along each edge of a room.

It steps to a tile beside it that is none of these, has no creep on it
and is still in reach of what it works on. With no such tile it stays
where it is and is not asked again for 25 ticks. Miners on their
container, upgraders on their tile, mineral miners and fighters are
never moved.

## Why

Since change 67 our own creeps ask an idle one to step aside. A league
member's creep passing through our room cannot ask, and the league
terms say we never block their movement. A spawn with a creep on every
tile around it cannot put out a new one. And a builder standing on the
road it works beside makes every hauler ask it to move.

This closes the open point "our creeps standing in exits or one-tile
passages" from the league passage work (change 45).

## Test

`test/movement/Mover.test.ts`, "idle creeps keep off the tiles others
need": off a road after 3 ticks and then still; out of a gate and away
from a spawn; a builder stays in reach of its site; a miner on its spot
and a creep in a corridor (nowhere better) stay, at no cost in orders.
