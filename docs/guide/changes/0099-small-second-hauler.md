# 0099: A small second hauler in rooms with large haulers

## What changed
From spawn capacity 2,300 (controller level 6) a room kept at least two
haulers of 16 sets (48 parts, 2,400 energy each). When the carrying
itself needs only one, as it does once links move what the sources dig,
the second is now a small hauler of 4 sets (12 parts, 600 energy):
`HAULER_SMALL_SETS` in `src/config/Tuning.ts`, body kind `smallHauler`,
ordered in `HaulingProcess`. With an enemy force here or next door the
room goes back to two large ones. 0 switches it off.

## Why
The second large hauler was only a spare, and making it holds the spawn
for 144 ticks. A plain "one hauler" was measured first and refused: the
spawn's energy was under half full twice as often.

## What the simulator showed
Three level 6 rooms (3, 2 and 1 links), storage, 8,000 ticks, fatigue on.
Energy = upgraded + built + change in storage.

| room | energy, two large | energy, large + small | spawn under half full, before | after | spawn idle while under half, before | after |
|---|---|---|---|---|---|---|
| spawn 20,32 | 57,234 | 69,043 | 11.5% | 8.5% | 0.0% | 0.2% |
| spawn 30,20 | 77,218 | 96,106 | 28.0% | 20.6% | 4.1% | 4.7% |
| spawn 25,25 | 86,208 | 95,856 | 26.2% | 22.8% | 2.1% | 5.1% |

Six sets instead of four gave the same energy and no better refill.

## What to watch live
Not seen live yet (the home room is below level 6). In the third room
the spawn stood idle with little energy more often (5.1% against 2.1%).
If a level 6 room's spawn waits for energy, set `HAULER_SMALL_SETS` to 0.
