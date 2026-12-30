# 0237: The road hauler is full size

## What was seen

Tick 75875627, about 1,800 ticks measured. Four remote sources with a finished road, 54 to 70 tiles from home, brought 5.3 to 5.9 energy a tick each, against the 10 a tick dug (and against 9.6 and 10.1 the same morning). Their containers stood full at 2,000 with 2,500 to 3,500 lying on the ground. About 17 a tick lost over the four.

Each had one hauler of 16 CARRY (800 a load). The plan had counted one hauler of 30 CARRY.

## Cause

A source with a finished road gets a road hauler: a hauler with one WORK part that mends the road as it walks. Its body was built as "a hauler for 150 less energy". From level 6 (2,300 spawn capacity) haulers come in a large size, and the line for that is 2,300: with 150 taken off, the road hauler fell under the line and came out at the small size. So the rooms reaching level 6 halved the road hauler they had counted on, at the moment the plan started counting large ones.

## What changed

- The road hauler's size class follows the room's spawn capacity, like every other hauler: 28 CARRY at 2,300 (1,400 a load, 2,250 energy), 16 as before in smaller rooms.
- The crew of a paved source is counted with the road hauler's load, the smaller of the two. Past about 65 tiles one load of 1,400 no longer carries 10 a tick, and a second, plain hauler is added.

## What to watch

- The four sources (W27S23, W27S22, W28S23, W25S21 at 23,15): energy brought per tick back near 10, containers no longer full.
- Spawn time in W26S23 and W29S22: each road hauler is 44 parts now, 26 before.

## Tests

- `test/creeps/Bodies.test.ts`: "makes the road hauler as large as the room's other haulers, less its WORK and MOVE".
