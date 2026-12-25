# Change 73: a larger miner for the rooms in the middle of a sector

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## What was missing

The nine rooms in the middle of every sector are keeper rooms, except
the one in the very middle: it has three sources of 4,000 energy, no
keepers and no controller. The bot already scored such a room like any
other remote room, but sent it the miner made for a reserved room. That
one has 6 WORK parts and digs 12 energy a tick, and a source of 4,000
refills 13.3 a tick, so a tenth of the energy stayed in the ground.

## What changed

A source that holds more than 3,000 and has no keeper gets the keeper
room's miner, sized for standing at the source the whole time: 7 WORK
parts to empty it and one to spare, where the spawn can pay for it
(1,100 energy). The return forecast uses the same body, so such a
source is also scored a little higher than before. With a smaller spawn
nothing changes.

## Why

It is 10 percent more energy from the same haul route for 200 energy
more per miner.

## Checked with

`test/colony/CenterRoom.test.ts`: a room with two sources of 4,000 next
door; at level 7 its miner has at least 7 WORK parts.
