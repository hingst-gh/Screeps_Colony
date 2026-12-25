# Change 63: three faults from the bug hunt

None was seen live. Each was found by checking the code against the
public game engine or by running disasters in the simulator, and each
has a test that fails on the old code.

## 1. Safe mode could be refused when it was needed

The game refuses `activateSafeMode()` once the controller's downgrade
timer is under half its full length minus 5,000 ticks: 5,000 at level
3, 15,000 at level 4, 35,000 at level 5, 95,000 at level 8 (engine,
`game/structures.js`). A new level starts the timer at exactly half,
so only 5,000 ticks above that line.

The bot topped the timer up only under 5,000 ticks, the point where a
level is about to be lost. Meanwhile it holds upgrading back whenever
extensions, a tower or storage wait to be built, and during a siege or
war. In the simulator a room that had just reached level 4 and was
building its extensions and storage fell to 13,001, under the line of
15,000, and would have had no safe mode for as long as the building
lasted.

Now the line is known for each level (`src/upgrade/Downgrade.ts`), and
the timer is topped up when it comes within 3,000 ticks of it
(`SAFE_MODE_DOWNGRADE_MARGIN`). One load of energy adds about a
thousand ticks, so the cost is next to nothing. The same line is used
everywhere upgrading is held back: building, siege, war and a lost
spawn.

The simulator now follows the engine here: the timer's full length
depends on the level, a new level starts it at half, and safe mode is
refused under the line, with none in stock, or while cooling down.

Test: `test/upgrade/Downgrade.test.ts`.

## 2. A lost room stayed in Memory for ever

When a room was lost its processes were stopped, but
`Memory.colonies[room]` stayed. Two things followed. Its last threat
level stayed too, and rooms are usually lost under attack, so no pixel
was ever made again ("a colony is under threat"). And the rooms it had
harvested still counted as our territory, where the bot may fire on
hostile players.

Now the record is cleared with the room. The record of the very last
room is kept while we own nothing, because that is how the bot tells a
respawn from a first start.

Test: `test/processes/Empire.test.ts`, "clears what Memory held about a
lost room".

## 3. Claimers sent again and again into a refusal

In a novice area the game allows three rooms whatever the Global
Control Level and answers a fourth claim with `ERR_FULL` (engine,
`creeps.js`, `GCL_NOVICE`). The bot only knew `ERR_GCL_NOT_ENOUGH`, so
it would have kept the target and made a new 650-energy claimer every
600 ticks. Both refusals now stop the search for 20,000 ticks. Our
present zone is a respawn area, which has no such limit; this matters
if the account ever starts in a novice area.

Test: `test/colony/Growth.test.ts`, "stops sending claimers when the
zone allows no more rooms".
