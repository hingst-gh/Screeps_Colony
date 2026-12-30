# 0234: Builders of late buildings wait up to the full reserve

## What was seen

Change 0233 had no effect in W29S22 (ticks 75865808 to 75868636): upgrading 7.7 points a tick (7.5 before), terminal 11.9 a tick (11.8 before), the upgrader empty 1,101 of 1,573 ticks.

Read live at 75868920 to 75868967: in the waiting half the builders did stand still and storage rose from 8,616 to 9,916. But the wait ended at 10,250, the same level under which the upgraders' container gets nothing. So below it neither got energy, and the moment storage crossed it the builders took it.

## What changed

Builders now wait, in their waiting half, while storage is under the reserve kept for now (20,501 in W29S22), not under half of it. Storage then passes 10,250 during the waiting half and the haulers carry what is above it to the upgraders' container.

## Files

- `src/build/BuildOrder.ts`, `src/processes/colony/BuildProcess.ts`
- `test/colony/Level6.test.ts`: with storage just over the upgraders' level, builders fetch nothing in the waiting half (they did before)
