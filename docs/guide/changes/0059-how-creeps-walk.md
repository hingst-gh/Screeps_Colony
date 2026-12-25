# Change 59: how creeps walk

## What it does

Creeps walked with the game's own `moveTo`. It searches a path that
treats every other creep as a wall, keeps it 10 to 20 ticks in Memory,
and searches again. A creep whose step fails orders the same step again
until the kept path runs out; a creep standing in a one-tile passage
stops everyone, for good.

Now all creeps except the fighters walk through `src/movement/Mover.ts`:

- a path is searched once per walk and kept in the heap;
- two creeps walking at each other trade places;
- an idle creep in the way steps aside (staying in reach of its work, off
  the road, off the walker's path) or trades places;
- miners on their container, upgraders on their tile, fighters and other
  players' creeps are never moved: the walker goes round;
- no move order is given that cannot succeed;
- ground is priced by the creep's own body, so a loaded creep short of
  MOVE parts follows the road and an empty hauler ignores swamp.

Defenders, guards and siege creeps keep the game's `moveTo`: their
position is chosen tick by tick by their own process.

## Why

A many-room empire is bounded by CPU, and walking is the largest single
cost of a creep. The comparison with top bots ranked cached paths and
traffic handling fifth. League members' creeps pass through our rooms,
so our idle creeps must not close a passage.

## Measured

`test/helpers/grid.ts` is a new small test world with a real path
search, creeps that block each other, the game's way of settling move
orders, fatigue and room exits. `test/movement/Traffic.test.ts` runs the
same hauling traffic the old way and the new, 1,000 ticks:

| Haulers | Loads, old | Loads, new | Searches, old | Searches, new |
|---|---|---|---|---|
| 4 | 47 | 61 | 395 | 178 |
| 8 | 94 | 120 | 813 | 342 |
| 16 | 38 (jammed at the gate) | 223 | 12,236 | 684 |
| any, with an idle creep in the gate | 0 | as above | | |

The big simulator lets creeps share tiles, so it shows nothing about
traffic; its timings are unchanged apart from one tick saved at each
room crossing.

## If creeps stall live

`walking("stock")` in the console switches back to the game's own
`moveTo` at once. `walking()` shows the account.

## Not yet

Idle creeps choosing where to stand (off roads, exits and passages
before anyone has to ask), one search for a whole multi-room walk, and
paths shared between haulers of one route.
