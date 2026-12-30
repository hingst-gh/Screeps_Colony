# Season 12 record

A running record, filled in as the season goes, so the recap at the end is
not written from memory. Times are US Central.

## The season in short

- Runs December 1, 2026 (ticks from 18:00 UTC) to February 1, 2027. About 3.8 seconds per tick.
- First world with Terminal Nodes: terminals reach each other only next door or through an unbroken chain of active nodes.
- Raider Nests in highway rooms send creeps to destroy nodes.
- Score comes only from factory commodities sold to NPC traders through a connected terminal.
- Fixed 100 CPU, NPC orders only, terminals send only to our own terminals, no portals.
- Drenin's aim: a test run of the bot under season rules.

## Our position

| | |
|---|---|
| Server | `https://screeps.com/season`, shard `shardSeason`, code branch `default` |
| Room | E3S22: 2 sources, mineral zynthium, spawn placed by Drenin |
| Joined | December 23, tick 503,381 (about 22 days after the start) |
| Deploy | Every `main` build is uploaded to the season too (PR 31) |

## Plan for score

NPC traders buy alloy, wire, cell and condensate (419 each) and the higher
goods made from them; plain bars have no buyers (market read December 23).
With zynthium the route is: zynthium bar + metal from highway deposits =
alloy. That needs room level 6 (extractor, terminal) and level 7 (factory).
Higher goods need a power creep and are out of reach this season.

Scouted December 23 (11 highway rooms on row S20 and column E0): the only
deposit in reach was biomass, in E2S20. No metal. So the likely route is
cell = lemergium bar + biomass, which needs a second room with lemergium
(free ones: E2S26, E5S25, E6S24, E6S19) and Global Control Level 2. The
factory choice must follow the deposits and bars actually on hand.

Raider Nests turned out to be keeper lairs in highway rooms, each with one
Source Keeper creep (5,000 hits). Most highway nodes near us were already
destroyed. The crossroads E0S20 holds a terminal, probably the NPC trader, so
selling depends on a live chain of nodes to it.

## Code pieces

### Season-only (to be removed from `main` at season end)

| Piece | Where | Why it exists | Added |
|---|---|---|---|
| Season deploy step | `.github/workflows/deploy.yml`, last step | Uploads each build to the season server | PR 31, Dec 23 |
| Season switch | `src/season/Season.ts` | `Season.on()` is true on shard `shardSeason`. Every season-only rule is read through this file | Dec 27 |
| Useful minerals for claiming | `Season.usefulMinerals()`, used by `ExpansionProcess` (`useful` in the claim context) | Only Z, L, U and K add to a room's claim score: their bars pair with the deposits for level 0 goods. X, H and O add nothing. The second room E4S21 (catalyst) was claimed before this rule | Dec 27 |
| Highway raiders | `src/season/Raiders.ts`; used by `DepositProcess` (deposit harvesters) and by `Mover` (path searches) | Every highway room has a keeper lair and a raider that hunts the terminal node. In the season the lair no longer rules the room out. A deposit is worked only while raider and node are more than 5 tiles from it (`CLEAR_OF_DEPOSIT`); a harvester with the raider within 5 steps away and waits (`STEP_AWAY_WITHIN`); paths are closed 4 tiles round the raider (`PATH_BLOCK`); a deposit the raider stays beside for 300 ticks is left for 1,500 (`GIVE_UP_TICKS`, `SHUT_TICKS`). The node is found by `structureType` containing "node" (`NODE_TYPE_HOLDS`), not yet checked on the server. Nothing attacks the raider or the node | Dec 27 |
| Terminal built without waiting | `src/build/LateBuilds.ts`, `share` | Outside the season terminals are built one room at a time and share the income with upgrading; the season's score is sold through terminals, so there it is built at once | PR 343, Dec 30 |

### Shared code built because of the season (stays)

| Piece | Where | Note | Added |
|---|---|---|---|
| Server setting documented | `scripts/screeps.mjs` header | The tool already took any server; only the comment is new | PR 31, Dec 23 |
| Mineral mining | `src/minerals/MineralPlan.ts`, `src/processes/colony/MineralProcess.ts` | "Minerals ROOM": one self-hauling miner digs into storage; waits under 20,000 storage energy or at 100,000 stock | PR 33, Dec 23 |
| Level 6 building | level 6 block in `BuildProcess` | Places the terminal site and an extractor on the mineral. The terminal is built but not yet used | PR 33, Dec 23 |
| Factory, stock and selling | `src/processes/colony/TradeProcess.ts`, `src/trade/FactoryPlan.ts`, `StockPlan.ts`, `MarketPlan.ts` | "Trade ROOM": factory site at level 7, one keeper creep between storage, terminal and factory, sells every 25 ticks. Not yet run against the real market | PR 35, Dec 23 |

## Log

| Date | Tick | What happened |
|---|---|---|
| Dec 23 | 503,381 | Bot uploaded and started. Room level 1, first creep harvesting. |
| Dec 23 | | PR 33 deployed to both worlds: extractor, mineral mining and terminal site at level 6. Next in order: factory (bars, then alloy), terminal stocking and selling to NPC orders, highway deposits. |
| Dec 23 | 503,500 | Scouted highways: biomass only, raider nests, dead nodes. PR 35 deployed: factory, stock keeping and selling. |

## What was tried and how it went

Nothing to report yet.

## Learnings

- The season server has its own code branches and Memory but accepts the same auth token.
- Scout the deposits before picking a room: our mineral (zynthium) does not match the local deposit (biomass needs lemergium).
- The API shows any room's objects without vision, and map-stats gives minerals and owners for many rooms in one call.
- Joining 3 weeks late leaves about 900,000 ticks; reaching a factory (level 7) uses a large part of that.

## Recap (written at season end)

To be written: final level and score, what worked, what did not, what to
keep for the main world, what to do differently next season.
