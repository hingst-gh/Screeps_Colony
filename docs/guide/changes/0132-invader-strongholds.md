# 0132: Invader strongholds

## Why
The owner asked for ways of taking care of a "fortress": an Invader
stronghold, the core with towers that the game puts into a Source
Keeper room of every sector. Until now the bot only took its hunters
out of such a room.

## What changed
- New `src/strongholds/StrongholdRules.ts`: the game's rules for the
  five levels, read from its source (towers, ramparts, creeps, refill,
  loot, timers).
- New `src/strongholds/StrongholdPlan.ts`: where a squad can stand,
  what squad destroys a stronghold, what that costs, what the loot is
  worth, and `choose`, which picks between ignoring it, waiting for it
  to go and attacking it. Nukes are weighed and never chosen.
- New process `Strongholds ROOM` under every colony
  (`src/processes/colony/StrongholdProcess.ts`). It does nothing below
  controller level 6 and nothing while no stronghold is known within 4
  rooms. When the sums say an attack pays it makes the squad (below
  every other wish), marches it next door, fights from three tiles off
  the core, pulls back to mend when hurt, and carries the loot home.
  Levels 1 to 3 only; levels 4 and 5 are described and left alone.
- The room note now keeps where a core stands, when a deploying
  stronghold gets its towers and when it collapses.
- Hunters and miners stay in a keeper room while a stronghold there is
  still deploying (5,000 ticks in which nothing shoots) and leave 150
  ticks before its towers appear. The room counts as free again from
  the tick the collapse timer runs out, without waiting for a look.
- Level 0 cores that only reserve a remote room were already destroyed
  by a guard; nothing changed there.

## How to see it
`explain("Strongholds ROOM")` lists each known stronghold, what was
chosen and every way that was weighed. The rules, the table of ways and
the costs are in `docs/guide/strongholds.md`.

## Not yet seen live
None of it. Our rooms are level 4 and lower, and no room of ours works
a keeper room. Tested: the sums (17 tests) and a whole colony at level
8 destroying a level 1 stronghold played by the game's rules
(`test/colony/Stronghold.test.ts`).
