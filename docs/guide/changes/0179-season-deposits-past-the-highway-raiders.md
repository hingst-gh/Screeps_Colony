# 0179: Season: deposits are harvested past the highway raiders

## Why

In Season 12 every highway room has a keeper lair, and the deposit code refuses any room with a lair. So no deposit would ever be harvested there, and the season's score needs deposits (metal in E0S23 with our zynthium makes alloy).

What the season thread saw on December 23 and 27: the lair's creep (owner "Source Keeper", 17 TOUGH, 13 MOVE, 10 ATTACK, 10 RANGED_ATTACK, boosted) does not guard the lair. It hunts the room's terminal node, stands beside the node or its ruin, and moves when the node regrows elsewhere. It has not been seen attacking a creep; a reach of 3 is assumed.

## What changed

All of it is season-only, in `src/season/Raiders.ts` behind `Season.on()`, and listed in `docs/seasons/season-12.md`. On the main world nothing changes: rooms with a keeper lair are still never entered for deposits.

- In the season a highway room's lair no longer rules its deposit out.
- With sight of the room, the raider and the node (or its ruin) are found each tick. A deposit is worked only while both are more than 5 tiles from it.
- A deposit harvester with the raider within 5 tiles drops what it was doing, steps away and waits. It goes on when clear.
- Path searches close the tiles within 4 of the raider (all creeps that walk with the Mover, in the season only).
- A deposit the raider or node stays beside for 300 ticks is left for 1,500, so the harvester does not grow old waiting.
- Nothing attacks the raider or the node.

The five distances and times are named constants at the top of `Raiders.ts`.

## Not checked

- The node is recognised by a `structureType` that contains "node". Nobody has read the real type name from the server yet.
- Whether the raider attacks creeps at all, and at what range. The distances are guesses to be corrected from the first real trips.
- Deposits still need controller level 6 and storage, so none of this runs in the season before then.

## Tests

`test/deposits/Raiders.test.ts`.
