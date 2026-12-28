# 0215 Siege: every wrecker works at the wall, and the labs hear of a squad early

## Why

The first practice siege with a boosted squad (seven creeps, the lowest
boosts, against our own level 5 room) lost two creeps and broke
nothing. Three things went wrong in a row, and none of them was the
fight itself.

1. **The labs were too slow.** Asked creep by creep, they loaded one
   compound at a time while the first creep stood waiting. One of five
   compounds reached the creeps in 300 ticks, the labs gave the first
   creep up, and the squad never left home. (The second try had the
   labs filled by hand.)
2. **One wrecker of three worked.** The front tiles at a wall were
   handed out afresh every tick: nearest first, in the order the creeps
   happen to be listed. A wrecker one step along the wall was given the
   tile its neighbour was working on, and the neighbour the next one.
   Each then waited for the other. The third stood in the strip by the
   border behind the ranged fighter, changing places with a healer
   every tick.
3. **The squad gave the wall up.** With one wrecker at work the wall
   needed 138 more ticks. Another wall was judged to need 65, reckoned
   as if all three would work there with nobody mending it. So the
   squad left a wall it was a fifth of the way through and walked round
   the outside of the base, strung out over eight tiles, under both
   towers. A wrecker and the ranged fighter died on that walk.

## What changed

- **A wrecker keeps its front tile.** The tile each wrecker is given at
  a wall is remembered until that wall falls or the squad turns to
  another. It is remembered by the tile, not by where the creep stands:
  a creep that only passes over a front tile on its way does not take
  it. (Keeping by position was tried first and made two wreckers change
  places every tick in another test.)
- **A change of way in is judged at the pace really reached.** Both
  walls are reckoned at the net pace measured at the wall worked on,
  since the defender mends the other wall too and creeps that found no
  place here will find none there. A squad not yet at work (less than
  half its strength applied) has no pace to judge by and does not
  change its way for a time reckoning. The old rule for a wall that is
  mended as fast as it is broken stands.
- **The labs hear of the whole squad when gathering starts.** The
  planning thread's lab code can now hold what a squad will need
  (change 0214). The siege tells it the sum for the whole squad the
  moment it decides to gather, and again every 1,200 ticks while it
  gathers. No creep goes to the labs before everything stands in them,
  or before 900 ticks have passed; after that the old way is tried, so
  labs that never report ready cannot keep a squad at home for good.
  The labs are let go when the gathering ends, for the march or for
  good.
- **The wall each border is given is judged too.** The planner judged
  the walk past the cheapest wall only, while a squad coming in by
  another border was given a wall nearer to that border. Such a wall is
  now kept only if the walk behind it can be healed; otherwise that
  border is given the wall that was judged. (In the level 6 practice
  room the plan named one wall and the squad attacked another.) This
  part has no test of its own.

## How it was found, and a new test world

The practice room was rebuilt in our own test world from the match's
recording: its terrain, ramparts, towers and buildings
(`test/siege/fixtures/practice-room-level5.json`, turned so that the
border the squad came in by is the one our test squads use). Placing
the squad where the match had it reproduced the fault at once: one
wrecker at work, then "changing the way in".

With the fix all three wreckers are at work within a few ticks, the
300,000-hit rampart falls in about 40, and in the test world the squad
goes on to take the room without losing a creep. The test world has
towers that fire and are kept fed, but no defenders, no builders and no
tower mending the wall, so that last part is not yet a result. The next
practice match will say.

## Settings

`SIEGE_LABS_RENEW` 1,200 and `SIEGE_LABS_WAIT` 900 in `Tuning.ts`.

## Where to look

`SquadBrain.policy` (the `posts` it remembers, and the "changing the
way in" rule), `SiegeProcess.labsSet`, the end of `SiegeProcess.choose`.
Tests: "sets all three wreckers to work in the practice room...",
"tells the labs the whole squad's need...".
