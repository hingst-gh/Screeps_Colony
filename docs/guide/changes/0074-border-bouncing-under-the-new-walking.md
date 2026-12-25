# Change 74: creeps bouncing on room borders under the new walking

Seen live in W29S22 at the 10:40 PM check on 2026-12-24, after change
67: of 607 border crossings by remote crews, 361 bounced for 4 ticks or
more. A miner flipped between two rooms for about 770 ticks. Both
remote sources brought home less than their crews cost.

## Cause

The game's path search works on one big map, so a path may cross a
border on a slant: from the exit tile at 43 to the tile at 44 on the far
side. The game does not move creeps that way. A creep that steps onto
an exit tile is carried straight across, to 43. It arrived one tile
beside its path.

`Mover` then found the path's next tile to be in the room just left,
took that for "standing on the exit, about to be carried over", and gave
no order. Standing still on an exit tile, the creep was carried back;
there the same reading applied; and so on.

## Fix (`src/movement/Mover.ts`)

- A creep that is not where its path expected picks the path up at its
  first tile inside the room it is in, one step away and not on the
  edge. Failing that it searches again from where it stands.
- "The game carries it over" is now read only when the path's next tile
  lies just across the border and the path goes on from there, not back.
- A creep on an exit tile never waits: with no path, or with no way
  round found, it takes one step into the room.

Also here: the creep runner stops handing out tasks 8 CPU before the
game would stop the bot for the tick (limit plus bucket), keeps the
remaining creeps' tasks, and starts with those creeps next tick. A tick
cut off by the game loses that tick's Memory changes.

## Test

`test/helpers/grid.ts` now lets the search plan slanting border steps as
the game's does, and takes fatigue off a creep that steps onto an exit
tile (engine: `movement.js`). `test/movement/Mover.test.ts`, "crossing a
room border": fails on the old code (the creep reappears in the room it
left), passes on the new. `test/creeps/CpuCut.test.ts` for the CPU stop.

## Meanwhile

The live colony was switched to the game's own walking with
`walking("stock")` at 10:52 PM, and back with `walking("new")` once this
was live.
