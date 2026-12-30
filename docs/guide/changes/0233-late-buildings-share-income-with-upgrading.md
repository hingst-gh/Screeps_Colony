# 0233: Late buildings share the income with upgrading; reserving asks less of an idle spawn

## What was seen

W29S22, level 6, ticks 75863326 to 75865808. The terminal site (100,000 energy) was built at 11.8 a tick. The room upgraded at 7.5 points a tick, against 21.6 before; its one 21-WORK upgrader stood empty 530 of 868 ticks. Builders took the sources' energy at the source containers, so little reached storage; storage hovered at 8,000 to 11,600, and under 10,250 (half the reserve kept for now) the upgraders' container gets nothing. Three labs and an extractor, 150,000 more, were next. The other rooms would meet the same at level 6.

Separately, W28S23 went from reserved to not ("1.4 times the extra cost, under the 1.5 needed") with the spawn 47% busy, and remote income there fell from 14.3 to 8.3 a tick.

## What changed

**Sharing.** While only late buildings (terminal, extractor, labs, factory, observer, power spawn, nuker; roads beside them do not count) are open and storage is under the level at which upgraders are fed, builders fetch energy from containers, storage and sources only during half of every 200 ticks. They still pick up loose energy and build what they carry. In the other half the income reaches storage and, above the line, the upgraders. Not while enemies are in the room or a siege is on: builders mend the walls then. Above the line nothing is held back.

The owner's priority is Global Control Level; a terminal or labs with nothing to trade or brew yet can take twice as long.

**Reserving.** The return asked of a reservation is 1.2 instead of 1.5 while at least a fifth of the spawns' time is unused, and a room already reserved is kept down to nine tenths of the bar. At 1.2 the extra energy still pays for the reserver, the bigger miner and the extra haulers with a fifth over.

## Files

- `src/build/BuildOrder.ts`: `LATE`, `waitsForUpgrading`
- `src/creeps/WorkerDuties.ts`: option `hold`
- `src/processes/colony/BuildProcess.ts`: sets it for builders; explain line
- `src/defense/SiegePlan.ts`: `savingLine`, used by hauling too
- `src/outposts/ReservePlan.ts`: `need`; `verdict` takes the bar
- `src/processes/colony/OutpostsProcess.ts`, `ReserveProcess.ts`, `types/memory.d.ts`: the bar that applied is kept and shown
- `src/config/Tuning.ts`: `LATE_SITE_BUILD_SHARE`, `LATE_SITE_WINDOW_TICKS`, `RESERVE_IDLE_SPAWN_SHARE`, `RESERVE_MIN_RETURN_IDLE`, `RESERVE_KEEP_FACTOR`
- Tests: `test/build/BuildOrder.test.ts`, `test/colony/Level6.test.ts`, `test/outposts/ReservePlan.test.ts`

Not yet seen live. The half share and the 1.2 are starting values.
