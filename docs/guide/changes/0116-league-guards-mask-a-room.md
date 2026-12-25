# 0116: A league member's posted fighters mask a room too

## Why
After change 0113 a scout looked at W28S25 and found two of Psyche's
guards, but no miner and no reservation at that moment. The mask goes
by workers, so the room looked free again.

## What changed
A look at a room notes when a league member's fighting creeps (ATTACK,
RANGED_ATTACK or HEAL) were there (`post` in the note). Outside the
agreed rooms that masks the room for 1,500 ticks after they were last
seen (`LEAGUE_GUARD_MEMORY`), renewed at every look that finds them.
`masked()` then says "had fighters posted there".

## Limits
An army only passing by masks a room outside the agreed rooms for
1,500 ticks. Inside the agreed rooms nothing changes: the league
travels through them and that never counts.

## Test
`test/conduct/LeagueMask.test.ts`.
