# Change 91: the walking code really runs in the tests, in a world where creeps block each other

Test simulator only; no change to how the bot plays. It is listed here
because of what it found.

## The walking code had never run in the whole-colony tests

The bot's own walking code (change 62 and later) went live on the
night of December 24. The big test simulator had no value for one of
the game's constants (`MOVE`). The walking code stopped with an error
on every creep, and its safety net, which is there so one creep's bad
path cannot stop the others, quietly handed each creep to the game's
own `moveTo`. So every whole-colony test since then had been testing
the fallback, not the walking code. In the live game the constant
exists, so the walking code does run there.

The simulator now has the constant, and a test checks that searches
and move orders are counted, which only the walking code itself does.
The traffic thread made the safety net report what it catches
(change 79).

## A world as tight as the game's

`sim.solid = true` (the older `sim.collisions` now means the same):

- creeps block each other, and move orders are settled together at the
  end of the tick by the engine's own rules (`processor/intents/
  movement.js`): one creep per tile, a creep may follow one that leaves,
  two may trade places, and a creep whose way is shut stays, with the
  whole queue behind it;
- a real path search over terrain and cost maps, across rooms, with
  the game's rules for borders and for how many rooms it may open;
- buildings, sources, minerals and controllers cannot be walked
  through;
- a new creep is inside its spawn until done, then leaves onto a free
  tile beside it, or waits if there is none.

## What running the walking code there found

Faults in the walking code, all sent to the traffic thread, which owns
it:

1. A miner and a pioneer traded places on a single digging spot every
   tick, for good. Fixed in change 79.
2. A tired creep that was moved off its path by something else (told to
   step off a building site) was walked straight back onto the tile it
   had left, again and again. Fixed in change 81.
3. A path kept running over a tile for up to 50 ticks after a building
   site was placed on it. Fixed in change 81.
4. The border bounce that was live on the night of December 24. A walk
   to the room next door let the search use two rooms. The game counts
   a room the first time the search looks at any tile in it (checked in
   the game's own source, `pf.cc`), so a creep one step inside a border
   often spent its second room on the room behind it, got a path that
   stopped at the border, and was then carried back and forth every two
   ticks for good. On the colony's real ground the remote miners for
   rooms two away never arrived. Fixed in the traffic thread's
   change 84; remote income in that run went from 57,000 to 174,000
   energy in 12,000 ticks.
5. A path could take a slanted step onto an exit
   tile and a slanted step off it when that costs the same as walking
   beside it, and the creep was carried out. Fixed in change 89; the
   same run now shows 48 border bounces where it showed 21,661.

One fault in the economy, sent to the planning thread and fixed in its
change 84: creeps that only spend unused energy were counted as spawn
time that could not be given up, so a colony's remote crews could die
of age and never be replaced.

And one good result: a whole colony, from one spawn, grows to level 3
in the tight world, with a wall and a one-tile gate between the spawn
and a source, with no jam, no two creeps on one tile and no blocked
spawn, and digs within 1 % of what the world without collisions gives.

## The colony's real ground

`test/fixtures/liveRoom.ts` holds the terrain of the room the colony
lives in (rock and swamp only; no bot logic reads it). The room has one
way out, to the south, so every remote source but one is two rooms
away. `test/colony/LiveGround.test.ts` plays a colony on that ground in
the tight world.

## Tests

`test/colony/TightWorld.test.ts` and `test/colony/LiveGround.test.ts`. One older test
(`Simulation.test.ts`, a source with a single digging spot) now gives
the miner one tick to receive its task before the pioneer arrives: a
creep at work keeps its tile, one with no task yet does not.
