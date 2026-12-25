# 0078: Nukes on their way are seen and prepared for

## What changed

The bot did nothing about an incoming nuke. A new process per colony,
Nukes, looks for one every 50 ticks (`src/processes/colony/NukeProcess.ts`,
arithmetic in `src/defense/NukePlan.ts`).

When a nuke is on its way:

- The owner gets one game notification per nuke: where it lands, from
  which room it was launched, and in how many ticks.
- For each key building in reach (spawn, storage, terminal, tower, power
  spawn, nuker, factory, lab, in that order) it works out the rampart
  needed: 10 million on the landing tile, 5 million within two tiles,
  added up over all nukes, plus 200,000.
- A rampart site is placed where one is missing, and builders raise
  these ramparts before any other work (the "fortify" duty). The colony
  keeps builders for as long as hits are missing.
- A need above what a rampart can hold at the controller level is listed
  as "cannot be saved".

## Why

The Respawn Area walls drop on 2027-01-11 and the players around us are
at level 6 to 7; a level 8 room has a nuker. A nuke gives 50,000 ticks
of warning, which is enough to raise 5 million hits (50,000 energy) if
the bot starts at once, and not if nobody notices.

## Limits

- The creeps in the room still die at the landing. Walking them out,
  and not spawning in the last ticks, is the next step.
- Safe mode is blocked for 200 ticks after a landing; nothing is done
  about the attack that usually follows beyond the normal defense.

## Settings (src/config/Tuning.ts)

`NUKE_CHECK_TICKS` 50, `NUKE_RAMPART_MARGIN` 200000.

## Not seen live yet

Played through in the simulator (a nuke beside the spawn at level 6:
notification, rampart site on the spawn, builders raising it).
