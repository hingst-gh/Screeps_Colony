# Change 40: miners from the start

## What was seen

About 1,760 ticks after the restart in W29S22 the room took in 8.5
energy a tick while its two sources refill 20. Source A still held
2,478 of 3,000 when it refilled, and the spawn stood idle with every
wish filled.

The cause is the pioneer's body. For 300 energy it has one WORK part
(`WORK, CARRY, CARRY, MOVE, MOVE`), so it digs 2 a tick, needs 50 ticks
to fill up, and then walks 15 tiles each way. Six pioneers bring in 6
to 8 a tick however the work is shared. The old rule left every source
with more than two free tiles to pioneers until stage 2, which needs
five extensions, and five extensions cost 15,000 energy.

## What changed

- Every source gets miners from stage 1 on. A 300-energy miner has
  2 WORK and digs 4 a tick without walking.
- While the miners on a source dig less than it refills, a second one
  is ordered where there is a tile (`MINERS_PER_SOURCE_MAX` is now 2).
  A third is never ordered. Once the room can build one miner that
  digs it all, there is one per source again: the weakest steps aside
  as soon as the others dig what the source refills.
- Order at the spawn in stage 1: the first two pioneers
  (`EARLY_MINER_AFTER_PIONEERS`), then miners (priority 65), then
  further pioneers (60). A miner alone carries nothing, so it never
  comes first.
- Pioneers stay what carries, builds and upgrades in stage 1. Their
  number already follows the tiles miners leave free plus one per 250
  energy lying unused, so they grow with what the miners dig.
- `CRAMPED_SOURCE_SPOTS` is gone: the special case it made is now the
  rule.

## Measured in the simulator

A room shaped like W29S22 (sources 15 tiles from the spawn, 4 and 2
free tiles), from a bare spawn:

| | old rule | new rule |
|---|---|---|
| five extensions (stage 2) | tick 2,494 | tick 1,641 |
| level 3 | tick 7,525 | tick 6,804 |
| energy dug in the first 1,500 ticks | about 10,000 | about 21,700 |

An open room with 8 free tiles at each source: five extensions at tick
1,613, against 1,994 with one miner a source.

Also tried and not taken:

- More pioneers (12, four a source): five extensions at 2,318. Each
  still digs with one WORK.
- Entering stage 2 at 300 or 400 capacity (miners, haulers, builders
  at once): 2,015 to 2,450. Haulers and builders at 300 energy are too
  small, and the builders could not spend what arrived.
- Three miners a source: no better than two.
- Miners before any pioneer: slightly faster (1,548), but a room with
  no pioneer and only miners cannot feed its spawn except by the
  spawn's own trickle. Not worth the risk.

## Cost

Miners in stage 1 drop on the ground, and a pile loses about 1 energy a
tick. With four small miners that is about 4 a tick until stage 2
brings containers.

## What to watch

- A one-source room orders its first scout about 100 ticks later than
  before (around tick 450), because the miners come first. Its first
  remote source follows at once.
- When the room can build a bigger miner, the small pair is replaced
  one at a time. That is two extra miners per source over the first
  3,000 ticks.
