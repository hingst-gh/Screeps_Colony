# Change 62: remote crews stuck on a room border

Seen live in W29S22 on 2026-12-24, about 25 minutes after change 58,
and spotted by Drenin: the crew for the source at 35,42 in W28S22,
which is reached through W29S23 and W28S23, never arrived. The miner
and three haulers went back and forth over the border between W29S22
and W29S23 every tick. Two haulers that had got through stood empty
beside a full source.

## Cause

A creep that walks into a room appears on its edge tile, and one that
stands still there is carried back out. When the room was only on the
way to another, the bot searched for a path from that edge tile to the
room after it, allowed to enter two rooms. Started on an edge tile, the
search can open the room behind first, and then may not enter the room
ahead at all. It returned no step, the creep stood still, and was
carried back. Rooms next door never showed this, because there the
room ahead is the goal itself. Change 58 was the first to send crews
through two borders as a matter of course.

## Fix

In `CreepRunner`, for a creep travelling to another room:

- On an edge tile whose far side is not the room it wants next, it
  first steps one tile into the room: straight in, or to either side
  when that is wall or taken.
- Crossing a room on the way, it walks to the nearest tile of the edge
  that leads on, searched in that room alone and remembered for the
  crossing. No search over several rooms is involved any more.

This holds for every creep that travels room by room: remote crews,
scouts, claimers, settlers, siege creeps.

## Tests

`test/colony/FarSources.test.ts`: which tiles lead in from each edge;
a creep sent two rooms away steps in from the edge of the room between,
leaves by the far edge and never returns to the room it came from.
The simulator does not carry a standing creep back over a border, so
the proof of the fix is the live check after the deploy.
