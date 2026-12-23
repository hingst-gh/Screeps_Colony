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

Open: which deposit types are near the room has not been scouted. The
nearest highway is row S20, 2 rooms north.

## Code pieces

### Season-only (to be removed from `main` at season end)

| Piece | Where | Why it exists | Added |
|---|---|---|---|
| Season deploy step | `.github/workflows/deploy.yml`, last step | Uploads each build to the season server | PR 31, Dec 23 |

### Shared code built because of the season (stays)

| Piece | Where | Note | Added |
|---|---|---|---|
| Server setting documented | `scripts/screeps.mjs` header | The tool already took any server; only the comment is new | PR 31, Dec 23 |
| Mineral mining | `src/minerals/MineralPlan.ts`, `src/processes/colony/MineralProcess.ts` | "Minerals ROOM": one self-hauling miner digs into storage; waits under 20,000 storage energy or at 100,000 stock | PR 33, Dec 23 |
| Level 6 building | level 6 block in `BuildProcess` | Places the terminal site and an extractor on the mineral. The terminal is built but not yet used | PR 33, Dec 23 |

## Log

| Date | Tick | What happened |
|---|---|---|
| Dec 23 | 503,381 | Bot uploaded and started. Room level 1, first creep harvesting. |
| Dec 23 | | PR 33 deployed to both worlds: extractor, mineral mining and terminal site at level 6. Next in order: factory (bars, then alloy), terminal stocking and selling to NPC orders, highway deposits. |

## What was tried and how it went

Nothing to report yet.

## Learnings

- The season server has its own code branches and Memory but accepts the same auth token.
- Joining 3 weeks late leaves about 900,000 ticks; reaching a factory (level 7) uses a large part of that.

## Recap (written at season end)

To be written: final level and score, what worked, what did not, what to
keep for the main world, what to do differently next season.
