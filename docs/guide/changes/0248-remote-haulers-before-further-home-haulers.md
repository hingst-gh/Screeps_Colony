# 0248: A dug remote source gets its hauler before a third home hauler

## What was seen

At the 10:17 PM check on December 31 (tick 75901073) W26S23 had run
dry: storage fell from 13,912 to 1,438 in 700 ticks and upgrading
stood still for about 100. Five home haulers of about 2,250 energy
were made from 75899857 to 75900376, at a spawn 82% busy. In the same
stretch two of its remote sources stood with full containers and
2,354 and 978 energy on the ground.

## Cause

The home haulers of that room are one age group and fall due
together. Since change 0240 home haulers beyond the first two were
made at priority 51.5, ahead of the first hauler of a dug remote
source (51). So the spawn replaced the whole home group first, the
remote sources waited, and the room paid for haulers while its income
lay on the ground two rooms away.

## What changed

Home haulers beyond the first two are made at 50.3: after a missing
remote miner (52), the first hauler of a dug remote source (51) and a
due reserver (50.5), still before builders (50). The first two home
haulers stay at 70.

## Why this order

Energy at a remote source with no hauler is lost: the container fills
and the pile decays. A third home hauler mostly carries from storage
to the upgraders; while it is missing that energy waits in storage
and is spent later.

## What was left alone

- The rampart builder in that room (about 4 energy a tick). The energy
  a line needs to reach its goal is the same early or late.
- The hauler seen "delivering to storage" beside the empty upgraders'
  container: with storage under half its reserve, storage is filled
  first (change 0161).

## How it was checked

The order is asserted in `test/colony/Level6.test.ts`. The whole suite
passed, 1,030 tests.

Not yet seen live. To check: at W26S23's next hauler change, remote
containers not full while home haulers are made, and storage not
under 3,000.
