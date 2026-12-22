# Change note 3: two bugs found in the first minutes on the live server

## What this fixes

**1. Processes forgot what they saved after their first tick.**
The game turns Memory into text after every tick and rebuilds it before the
next one. Each process was holding on to the record object it was created
with, so from the second tick on it was writing to a dead copy. Running
still worked, because the kernel reads the real records, but nothing a
process chose to remember was kept: `sleep()` had no effect, Build planned
every tick instead of every 25, and `explain()` showed first-tick values.
A process now fetches its record from Memory each time it needs it
(`src/kernel/Process.ts`).

**2. A pioneer could wait forever behind the miner.**
The source in W24S27 has a single tile to dig from. On the takeover tick a
pioneer was sent to dig while the miner already stood on that tile, and a
digging order never gave up. Three changes:

- A creep that is two tiles from its source and cannot get beside it gives
  up after 5 ticks and is given other work, usually carrying what the miner
  has dug (`HARVEST_BLOCKED_TICKS` in `src/config/Tuning.ts`).
- A miner counts as occupying a spot at its source even in a tick where it
  has no order yet, so pioneers are not sent to a full source.
- A source with one or two digging spots gets a dedicated miner already in
  stage 1 (`CRAMPED_SOURCE_SPOTS`), ordered after the pioneers. Pioneers
  taking turns on one tile dig 2 energy a tick; a miner digs 4 or more.

## Why the tests missed them

The simulator kept one Memory object for the whole run and let creeps share
tiles. It now rebuilds Memory from text every tick, as the server does, and
has an optional mode where creeps block each other and walls block
movement. The simulated copy of W24S27 uses that mode and has the source
walled in with one free tile. Both bugs now fail a test without the fix.

## How it was checked

101 tests pass. In the simulated W24S27 the room reaches level 2 within
400 ticks and stage 2 after about 4,600 ticks. That is slower than the
earlier estimate because the earlier copy of the room wrongly let several
creeps dig at once. Still unproven: real pathfinding and traffic.

## Things you may want changed later

- The 5-tick wait before giving up on a blocked source.
- Which sources count as cramped (now 2 spots or fewer).
- Stage 1 on a one-spot source is limited by the miner the spawn can
  afford. Replacing the miner with a bigger one as each extension is
  finished would speed it up; today it is replaced only when it dies.
