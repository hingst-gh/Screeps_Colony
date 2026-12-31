# 0238: A reserver that is due goes before builders

## What was seen

Tick 75878122. W26S23's reservation of W26S22 lapsed from about 75876036 to 75876671. The source there fell back to 1,500 and gave 5.8 energy a tick instead of 9.9. The new reserver had been ordered in time, with 371 ticks to spare, and was made only 570 ticks later: the spawn was 89% busy replacing remote haulers by the larger ones of change 0237, and the reserver (priority 49) stood behind two builders (50). Those two builders had little to do: the room's open sites were a terminal and an extractor waiting for another room's terminal to be finished.

## What changed

- **A due reserver goes before builders.** While we have a miner in the room, and the reservation would have less than half its renewal margin left (150 ticks) when a reserver ordered now arrived, the wish has priority 50.5. With a one-CLAIM reserver that stands there the whole time: while none that still counts is alive. A reserver ordered with the full margin stays at 49, as before.
- **One builder while late buildings wait their turn.** When the only open sites are late buildings (terminal, extractor, labs and the like) and another of our rooms has the turn to build its terminal, the room asks for one builder, not two. `explain("Build ROOM")` says so.

## Why

- A lapsed reservation costs about 4 a tick for each source in the room for as long as it lasts, plus the walk of the new reserver. A builder arriving 30 ticks later costs nothing measurable.
- The second builder took about 45 ticks of spawn time every 1,500 and 1,000 energy to stand beside sites that were not being built.

## What to watch

- reserved.py for W26S22, W25S21, W28S23, W28S22: no gaps in the reservation.
- Spawn busy share in the four rooms once the hauler fleet has been replaced; the plan's own figure for W26S23 (102% of its time asked for, against a limit of 70%).
- Off-turn rooms' terminal sites still growing when storage is over the reserve, with one builder.

## Tests

- `test/colony/Economy.test.ts`: "ranks the reserver before builders once a room it digs in is about to lose its reservation" (fails without the fix).
- The one-builder rule has no test of its own: it needs two colonies with terminal sites. The full suite passes with it.
