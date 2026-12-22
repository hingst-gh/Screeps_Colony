# Change 17: swamp counts in the forecast, and a road's swamp tiles are built first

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

## Swamp now counts in the forecast

Until now the forecast of a remote source treated every tile of the way
as open ground. It now counts the route's swamp tiles that have no road
on them, at five times the walking time of open ground for whatever the
creep carries or wears:

- **Mine it or not.** The return with a container and no road uses the
  slower round trip. More haulers are needed, the return is lower, and a
  source with much swamp on the way can fall under the 1.5 needed. That
  applies to a source already worked too: if its honest return is under
  1.5 it is given up, as any source is.
- **Road or not.** With a road the whole way swamp does not slow
  anything, so the gain from the road and its payback are better on a
  swampy route than the bot used to say.
- **Timing.** A hauler's last trip, and how early successors are
  ordered, use the slower trip as well.

`explain("Outposts <room>")` shows the number of swamp tiles for each
source.

**Your room today:** I worked out the three routes from the game's
terrain data. They are 52, 76 and 47 tiles, the same lengths the live
bot reports, and none of them crosses swamp. So no source you work now
changes its return or is dropped.

## Where to change it

`RemotePlan.tileOrder` for the order of tiles; `RemotePlan.pace`, `walk` and `round` for the walking times, all in `src/outposts/RemotePlan.ts`. The swamp tiles are counted in `src/processes/colony/OutpostsProcess.ts`.

## Limits and ideas

- A swamp tile takes five times the energy, so the first tiles of a
  road with swamp on it appear more slowly than before.
- Swamp is counted on the route the path finder returns, which prefers
  open ground only mildly. A longer way round the swamp is not compared.
- The routes in your room were traced with my own path search on the
  terrain data, not read from the live bot, so a tie between equal
  routes could differ.
- Not yet seen on the live server.
