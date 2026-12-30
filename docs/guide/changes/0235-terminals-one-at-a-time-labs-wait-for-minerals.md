# 0235: Terminals one room at a time, labs wait for minerals

## What was seen

Tick 75870730, all four rooms at level 6: 61.4 points a tick, against 95 a day before. Each room had a terminal site (100,000) and three lab sites (150,000): about 900,000 energy still to build, near a quarter of the 4.0 million points to the next Global Control Level. No room held a mineral for labs to work on.

In W29S22 the sharing of change 0234 held the builders back in their waiting half (terminal 260 per 100 ticks against 1,631), but the controller got only 820 in those halves: storage began each one near 9,000 and passed 10,250, where the upgraders start to be fed, only at its end.

## What changed

- **Terminals one room at a time.** Among our rooms' terminal sites the one furthest along has its turn. In the other rooms builders leave the late buildings alone while storage is under the reserve, and those rooms upgrade as before level 6.
- **Labs wait for something to work on:** 2,000 of any mineral or compound in storage and terminal, a creep waiting for a boost, or a lab already standing. Lab sites nobody has worked on are taken back; the block stays set aside.
- **The waiting half is the upgraders'.** While builders wait their half, the upgraders' container is filled from six tenths of the usual storage level.
- **Season:** the terminal is built without waiting, since the score is sold through it.

The owner's rule is to raise the Global Control Level as fast as possible; the terminals follow one after the other at about half a day each, and labs once the extractors have brought minerals in.

## Files

- `src/build/LateBuilds.ts` (new): `turn`, `share`, `labs`
- `src/build/BuildOrder.ts`: `waitsForUpgrading` takes the share
- `src/processes/colony/BuildProcess.ts`, `HaulingProcess.ts`, `src/config/Tuning.ts` (`LATE_SITE_FEED_SHARE`, `LAB_START_MINERALS`)
- Tests: `test/build/BuildOrder.test.ts`, `test/labs/Labs.test.ts`; `test/colony/AllLevels.test.ts` and the lab tests give the room a mineral
- `docs/seasons/season-12.md`

Not yet seen live.
