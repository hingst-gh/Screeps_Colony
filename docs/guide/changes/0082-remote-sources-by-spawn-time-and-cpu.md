# 0082: The number of remote sources follows spawn time and CPU

## What changed

A colony looked for a fixed number of remote sources: enough to reach
the income of two full sources in stage 1 and three from stage 2, and
never more than four. A room with two sources of its own therefore
stopped at two remote sources for good, whatever its spawn could carry,
and a Source Keeper room next door never got a place.

From stage 2 that target is now only a floor (`OutpostPlan.wantedBy`):

- The colony looks for as many remote sources as the spawn's free time
  carries, counted in usual crews of a miner and three haulers.
- When CPU has been measured, also no more than the free CPU carries at
  0.8 CPU a source, with a fifth of the limit kept back.
- At most 8 (`OUTPOST_SOURCES_MAX`, was 4).
- A source that is worked is not dropped because spawn time got short;
  its crew is simply not replaced, as before. Short CPU does reduce
  the count.

Nothing else changes: each source must still pay by its forecast
return, the best return is taken first, and a crew that does not fit
the spawn's time is not ordered.

## Why

The owner's direction for remote sources is that the return decides,
not a count. The Source Keeper thread also pointed out that keeper
rooms could never be chosen under the old target.

## Measured

Simulator replay on W29S22's terrain with tiredness on, 18,000 ticks,
five remote sources on offer (46 to 82 tiles away):

| | before | after |
| --- | --- | --- |
| Controller level 3 | tick 6,214 | tick 5,904 |
| Controller level 4 | tick 14,284 | tick 13,253 |
| Storage built | tick 16,729 | tick 15,198 |
| Remote sources worked at level 2 | 2 | 4 to 5 |
| Energy dug a tick around tick 5,000 | 30 | 44 |

The spawn stayed 20 to 55% idle.

## Settings (src/config/Tuning.ts)

`OUTPOST_SOURCES_MAX` 8, `REMOTE_USUAL_HAULERS` 3, `REMOTE_SOURCE_CPU` 0.8.

## Not seen live yet

W29S22 should take a third and fourth remote source once it is in stage
2. Watch the ledger: every remote source must still return more than
its crew costs.
