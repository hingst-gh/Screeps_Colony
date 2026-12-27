# 0173: A siege squad is never made ahead of the room's own crews; it is sized on the spawn time they leave free

## Why

Change 0172 asked for the last third of a siege squad ahead of the replacements for remote miners and remote haulers. That breaks the owner's siege rule of 2026-12-24: a siege must not interfere with normal room operations or economic output. Remote crews are income.

The waste that 0172 answered is real (a squad left one creep short, 60,000 energy, never marched), so it is now prevented from the other end.

## What changed

- Siege creeps are again asked for at priority -10, below every other wish, from the first creep to the last. `SIEGE_FINISH_PRIORITY` and `SIEGE_FINISH_SHARE` are gone.
- Before a squad is started, the time to make it is judged on the spawn time the home room's own crews leave free, not on its number of spawns. `SiegeProcess.freeSpawns(home)` takes the room's spawns and subtracts the share of a spawn that every standing wish other than the siege's needs to stay filled (the spawn ledger's sum: creeps wanted, times 3 ticks a part, over a 1,500 tick life).
- `SiegeProcess.making(parts, free)` is the longer of two estimates: the old rule of thumb (all spawns, a quarter lost) and the measured free time with 5% lost (`SIEGE_SPARE_SLACK`). A squad whose first creep would be too old by the time the last is made is refused before any energy is spent, with the reason: "takes about N ticks to make from the X spawn(s) of time the room's own crews leave free".
- Kept from 0170 to 0172: the squad waits clear of the base; a squad that stops growing for 300 ticks marches one wrecker short or comes home and the siege rests; the oldest creep's spare life decides the last moment to leave.

## What to watch

- A room whose crews keep its spawns nearly full now refuses a large squad outright. That is the rule working: the answer is a smaller squad, boosts, or a home with more spare spawn time.
- The free time counts standing wishes, not this tick's queue. A burst of rebuilding after an attack is not in it; the 300 tick stall rule still covers that case.

## Tests

`test/siege/process.test.ts`: "sizes a squad on the spawn time the room's own crews leave free, and asks for it below everything else"; the stall test now checks that every siege wish stays at priority -10.
