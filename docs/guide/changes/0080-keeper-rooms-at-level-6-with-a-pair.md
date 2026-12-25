# Change 80: keeper rooms one level earlier, with a pair of hunters

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## What was missing

No single creep under 2,900 energy beats a Source Keeper, and one that
keeps three lairs clear costs 3,500. A level 6 spawn holds 2,300, so
keeper rooms waited for level 7. The step from level 6 to 7 is the
longest a young colony has taken so far (3.6 million energy), and it is
exactly where three more sources of 4,000 would help most.

## The idea

A keeper shoots the weakest creep within 3 tiles for 100 a tick. Two
small creeps side by side can both heal that one. Two creeps of 4
RANGED_ATTACK, 4 HEAL and 8 MOVE (2,000 energy each) deal 80 a tick and
heal 96, so the keeper is dead in about 63 ticks and neither hunter
loses more than a tenth of its hits. One of them alone loses.

## What changed

- `KeeperPlan.hunter` still looks for one creep first. Where the spawn
  cannot make one, it looks for the cheapest body of which two win
  (`KeeperPlan.pairDuel`), each keeping at least half its hits, and
  ready for the next lair in time. With 2,300 energy that is the pair
  above for up to three lairs. With 1,800 (level 5) no pair keeps three
  lairs clear, so nothing changes below level 6.
- The return forecast in Outposts counts both creeps: their cost and
  their spawn time.
- The Keepers process orders two and directs them as a pair. The one
  whose name sorts first leads: it picks the lair and keeps 3 tiles
  from the keeper. The other takes the free tile beside it that is also
  3 tiles from the keeper. Both shoot; both heal whichever of the two
  is hurt more. They start on a fresh keeper only when both are there
  with nine tenths of their hits; one alone, or one whose partner is
  still on the way, waits out of every keeper's reach. Against Invader
  creeps the two are judged together.
- A slip found on the way: the least energy a hunter needs was worked
  out again on every question to the spawn. It is now kept.

## What it costs and brings

Two hunters cost 4,000 a life against 3,500 for the single hunter of
level 7, and their fight is longer (63 ticks against 50), so the miners
stand clear a little longer. In the test colony with one spawn the
spawn's time, not energy, decided how many of the three sources were
crewed.

## Checked with

- `test/keepers/KeeperPlan.test.ts`: the pair that is chosen, that one
  of it loses alone, that one creep is preferred where it can be made.
- `test/colony/KeeperPair.test.ts`: a keeper room next door to a level
  6 colony with 2,300 spawn energy, keepers played by the game's
  rules, 4,000 ticks: two hunters at a time, more than ten keepers
  killed, over 20,000 energy brought home, neither hunter under 40
  percent of its hits (the lowest seen was 78), no miner or hauler ever
  within a live keeper's reach.
- `test/colony/KeeperRoom.test.ts` (level 7, one hunter) unchanged in
  what it asserts.
