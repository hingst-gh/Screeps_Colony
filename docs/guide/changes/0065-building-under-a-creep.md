# Change 65: building where a creep stands

Found by reading the game engine, not seen live. The simulator did not
have the rule, so no test could have caught it.

## The rule

The game refuses to build anything a creep cannot walk over while a
creep stands on the site's tile: `build()` answers `ERR_INVALID_TARGET`
(engine, `game/creeps.js`). That covers spawns, extensions, towers,
storage, links, labs, the terminal and the other solid buildings.
Roads, containers and ramparts are not affected.

## What went wrong

The bot read that answer as "this job is over" and dropped the task.
On the next tick the builder was given the same site again, was refused
again, and so on. Every builder is sent to the same site (the one
closest to done), so all of them were stuck together for as long as
the creep stood there.

The creep on the tile is often a builder: one that finished the
extension next door and stopped, and then had the next site placed
under its feet. It still carries energy it cannot spend, so it never
leaves to fetch more. An idle hauler or a creep waiting for work can
hold a site up the same way. Building would have stopped until that
creep died of age.

## The fix

When a solid site is refused, `CreepRunner` looks at the tile. A creep
of ours standing there, the builder itself included, takes one step
onto a neighbouring tile that is open ground with no creep, no solid
building and no solid site on it. The builder keeps its task and builds
on the next tick. If the tile holds no creep of ours the task is
dropped as before (another player's creep, or a leftover building).

The simulator now has the rule too, and `lookFor` answers for
structures and construction sites as well as creeps.

## Test

`test/creeps/BuildUnderCreep.test.ts`: the builder on the site, an idle
creep on the site, the choice of tile to step to, and a road site that
is built with a creep on it as the game allows.
