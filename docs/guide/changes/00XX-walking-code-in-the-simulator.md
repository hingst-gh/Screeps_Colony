# Change XX: the walking code really runs in the tests, in a world where creeps block each other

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
- a real path search over terrain and cost maps, across rooms;
- buildings, sources, minerals and controllers cannot be walked
  through;
- a new creep is inside its spawn until done, then leaves onto a free
  tile beside it, or waits if there is none.

## What running the walking code there found

Three faults in the walking code, all sent to the traffic thread, which
owns it:

1. A miner and a pioneer traded places on a single digging spot every
   tick, for good: 40 ticks gave 40 pushes and 81 move orders, and each
   dug only every other tick. Fixed in change 79.
2. A creep that was moved off its path by something other than the
   walking code (told to step off a building site, or stepping in from
   a border) while tired was walked straight back onto the tile it had
   left, again and again. With a builder waiting for that tile to
   clear, the pair kept at it until the site happened to get finished.
   In one early-colony test this left twice as much energy lying by
   the miners.
3. A path keeps running over a tile for up to 50 ticks after a
   building site is placed on it.

And one result that is good news: a whole colony, from one spawn, grows
to level 3 in the tight world, with a wall and a one-tile gate between
the spawn and a source, with no jam, no two creeps on one tile and no
blocked spawn. It digs within 1 % of what the world without collisions
gives (69,452 against 70,158 energy by tick 4,000).

## Tests

`test/colony/TightWorld.test.ts`. One older test
(`Simulation.test.ts`, a source with a single digging spot) now gives
the miner one tick to receive its task before the pioneer arrives: a
creep at work keeps its tile, one with no task yet does not.
