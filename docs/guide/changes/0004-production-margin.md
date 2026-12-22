# Change note 4: dig more than the source refills, and replace creeps on time

## What this adds

You asked for production to overshoot what a source can give, so that
nothing is lost while a creep is being replaced or when a tick is skipped,
and for one miner per source with up to 6 WORK parts.

- **Miners grow to 6 WORK.** 5 WORK dig exactly what a source refills; the
  sixth is the margin. A 6-WORK miner needs 650 spawn capacity. Below that
  the miner is the biggest the room can build: 2 WORK at 300, 5 at 550.
- **Still one miner per source.** The only time two are alive is the
  handover described next.
- **A bigger miner takes over as soon as the room can build one.** The
  successor is ordered at full size only, walks to the source, and the old
  miner steps aside for good when it arrives. This works on a source with a
  single digging tile, where the two would otherwise block each other.
- **Replacements are ordered by need, not by a fixed 80 ticks.** The lead
  time is the time to build the creep, plus the walk from the spawn at that
  creep's own speed, plus 15 ticks. A heavy miner far from the spawn is
  ordered much earlier than a hauler. The same rule applies to every role.
- **Pioneer numbers follow the tiles miners leave free**, with a minimum of
  two, since pioneers still carry and build when a miner holds the tile.

All of it is decided from each room's own conditions: digging tiles counted
from terrain, spawn capacity, distance from spawn to source.

## Why it is built this way

- The miner decision is one small file with no game calls,
  `src/mining/MiningPlan.ts`, so the rule can be read and tested alone.
- A successor is never built smaller than full size. Otherwise a room short
  of energy could keep swapping one small miner for another.
- Hauling already had its margin: haulers are sized for trips 30 % longer
  than the straight distance (`HAUL_DETOUR`). I left that as it is; raising
  it further would bring back idle haulers.

## How it was checked

109 tests pass. In simulation, on a source with one digging tile: a 2-WORK
miner is replaced by a 5-WORK one and removed; when a miner dies of age its
successor is already there, and the tile is empty for at most 3 ticks.
Still unproven on the live server: real walking speeds on swamp and roads,
which the lead time does not yet look at.

## Things you may want changed later

All in `src/config/Tuning.ts`:

- `MINING_OVERSHOOT` (1.2): the margin. It sets the miner's largest size.
- `MINERS_PER_SOURCE_MAX` (1).
- `REPLACE_MARGIN_TICKS` (15) and `REPLACE_DEFAULT_DISTANCE` (25 tiles,
  used for creeps that have no fixed workplace).
- `PIONEERS_MIN` (2).
- The lead time assumes open ground. Swamp on the way makes a heavy miner
  arrive late; measuring the real path is a later improvement.
