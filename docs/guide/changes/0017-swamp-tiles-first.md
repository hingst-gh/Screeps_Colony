# Change 17: a road's swamp tiles are built first

## Why

A road tile is worth most where walking is slowest. For the current
450-energy hauler (6 CARRY, 3 MOVE), loaded:

| Ground | Ticks per tile | With a road | Ticks saved | Cost to build | Saved per 1,000 energy |
|---|---|---|---|---|---|
| Plain | 2 | 1 | 1 | 300 | 3.3 ticks per trip |
| Swamp | 10 | 1 | 9 | 1,500 | 6 ticks per trip |

So the same energy put into swamp tiles saves about 1.8 times as much
hauler time on every trip. These figures are calculated from the game's
rules, not measured.

## What changed

When the bot places a road's next sites it takes the route's swamp
tiles first, then the others, each from the drop-off point outward.
Nothing else changes: at most 3 sites are open at a time, a started
site is still finished before a fresh one, and the two gates that decide
whether a road is started are as they were.

## Where to change it

`RemotePlan.tileOrder` in `src/outposts/RemotePlan.ts`.

## Limits and ideas

- A swamp tile takes five times the energy, so the first tiles of a
  road with swamp on it appear more slowly than before.
- The forecast of a source's return still treats all ground as open; it
  does not yet count swamp on the route when there is no road. A route
  with much swamp is therefore worth more with a road than the bot's
  figures say.
- Not yet seen on the live server.
