# Change 77: digging the mineral in a keeper room

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## What was missing

Every keeper room has a mineral with a keeper of its own, and the bot
left it alone. A colony's own room gives one mineral type; labs and
boosts need several, and a keeper room next to a colony is the nearest
second type without claiming another room.

## What the game allows (read from the game's own code)

No extractor can be built in a room without a controller. The game
puts an extractor without an owner on the mineral of a keeper room, and
anyone may dig through it: one unit per WORK part, then the extractor
rests 5 ticks.

## What changed

- `src/keepers/LairMineral.ts` holds the arithmetic: how long a round
  of walking out, filling up and walking home takes, how many loads a
  miner brings in its life, and why a mineral is not dug.
- The Keepers process looks at the mineral of every keeper room the
  colony harvests. It is dug when an extractor stands on it, the spawn
  can make a hunter that keeps one more lair clear, storage holds
  20,000 energy and under 100,000 of that mineral, and a miner would
  bring home at least two loads. Then the hunter keeps the mineral's
  lair clear as well (a body of 4,400 energy where three lairs took
  3,500), and one miner (role `lairDigger`) is ordered once a hunter
  is alive.
- The miner fills up at the mineral, carries the load to storage
  itself and goes again, as the home room's mineral miner does. It
  stands clear of its keeper like the source miners, steps away from
  any live keeper on its way across the room, and goes home when armed
  Invaders are seen. It heads home in time to arrive alive with what
  it carries.
- A keeper room is never worked for its mineral alone: the sources
  decide, by return on investment, and the mineral rides along.

## Numbers

With 5,600 spawn energy the miner is 20 WORK, 10 CARRY and 20 MOVE for
3,500 energy. At 60 tiles a round takes about 360 ticks, so it brings
four loads of 500 in its life: about 2,000 units of a second mineral
for 3,500 energy plus 900 for the larger hunter. A mineral holds 15,000
to 70,000 and returns 50,000 ticks after it is dug out.

## Checked with

- `test/keepers/LairMineral.test.ts`: the round, the loads, the
  reasons for not digging, when the miner turns home.
- `test/colony/KeeperRoom.test.ts`: the keeper room now has a mineral
  with an extractor and a fourth lair; over 6,000 ticks the hunter
  keeps four lairs clear, at least 1,000 of the mineral reach storage,
  and neither the mineral miner nor any other worker is ever within a
  live keeper's reach.
- The simulator learned to dig a mineral through an extractor and to
  carry and hand over a resource other than energy.
