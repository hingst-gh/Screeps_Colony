# 0201 Siege: the wall and the crossing are chosen together

## Why

The replay of change 0200. At level 5 the squad came in beside its
wall, the first wrecker worked 22 ticks after entry and the rampart
fell: the first wall broken in self-play at that level. At level 6 the
wall that scored a little better lay behind the whole base. The squad
comes from the north, so it walked down the east side under fire, lost
its ranged fighter and left without touching a wall.

The crossing was chosen for the wall. The wall was chosen without
asking which border the squad comes from.

## What changed

For each border, the bot now looks at up to six walls that cost about
the same to break (within 1.3 times the cheapest, `SIEGE_DOOR_COST_SLACK`)
and takes the one with the shortest walk from that border, if that
saves at least ten steps over the cheapest (`SIEGE_DOOR_STEPS_SAVED`).
It keeps the crossing and the wall as a pair (`op.doors`, `op.aims`).
The squad uses the pair for the border it comes over.

## Checked

973 tests pass. Stress tables unchanged: 23 of 48 rooms, no creep lost.
There is no test of its own for the choice between two walls: the
self-play replay is the check.

## Not fixed

In the same replay, after the level 5 wall fell, the squad went on to a
wall seventeen tiles further in. It filed through the one-tile gap with
the healers in front, spread out, and lost eight of nine creeps to
towers at short range. A first rule against that (no healer ahead of
the leading wrecker) stopped the squad in a narrow passage and was
taken out again. This is the next thing to fix.
