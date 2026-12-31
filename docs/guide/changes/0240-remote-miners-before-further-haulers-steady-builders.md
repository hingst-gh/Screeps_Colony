# 0240: Remote miners before the third home hauler, and builders that are not scrapped and remade

## What was seen

Tick 75883166. Points fell from 77.9 to 70.9 a tick, mostly in W26S23 (22.5 to 15.8). Two faults there:

1. Four large home haulers (2,250 energy, 135 spawn ticks each) fell due together and were made in a row, 75881659 to 75882226, at priority 70. All three remote miners aged out in that time; their successors (priority 52) came from 75882337. Three sources stood idle 330 to 500 ticks and the reservation of W26S22 lapsed for about 570 ticks. The four haulers also emptied storage, 9,672 to 0.
2. With storage near empty, the room took a builder apart ("2 builders but energy for 1") and made a new one, four times in 570 ticks: scrapped 75882581, 75882593, 75882847, 75883051; made 75882586, 75882793, 75882970, 75883147.

## Cause

1. Every home hauler after the first had the same priority, above everything remote.
2. Builders are counted by the stock: one, plus one for each 2,000 in storage; a surplus one is taken apart under 500. A nearly empty storage jumps by a hauler's load of 1,400 and back within ticks, so it crossed both lines again and again.

## What changed

- **Home haulers beyond two wait for a missing remote miner.** While two home haulers that still count are at work, further ones have priority 51.5: after a remote miner whose haulers are alive (52), before the first remote hauler (51) and builders (50). With fewer than two, 70 as before; with none, 90.
- **The builders' stock is read slowly upward.** It falls at once with storage but rises at most 5 a tick, so a second builder is ordered only after the stock has really grown. A surplus builder is taken apart only after storage has been under 500 for 100 ticks in a row.

## Why

- A remote miner is 10 parts, 30 spawn ticks, and without it a paid-for crew of haulers, a reserver and a road earn nothing. Two home haulers keep the spawn and towers filled meanwhile.
- Each scrap and remake cost about 1,000 energy and 45 spawn ticks at a spawn 91% busy, for nothing.

## What to watch

- W26S23: remote miners replaced without idle sources at the next change of crew; points back over 20 a tick.
- Home rooms with more than two haulers wanted: energy lying at home sources or spawns waiting for energy while the third waits.
- No more "builders but energy for" lines in quick succession.

## Tests

- `test/colony/Level6.test.ts`: "ranks home haulers beyond two after a missing remote miner, and keeps its builders while a nearly empty storage jumps about" (the builder part fails with the old settings).
