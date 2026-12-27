# 0178: In the season, only useful minerals count when choosing a room to claim

## Why

In Season 12 the bot claimed E4S21 as its second room. Its mineral is catalyst, which no level 0 good uses. The season's score comes from commodities, and those need bars of zynthium, lemergium, utrium or keanium together with a deposit.

The shared rule was already there: a mineral none of our rooms digs adds 12 to a room's score. It treated every mineral alike.

## What changed

- New file `src/season/Season.ts`, the one switch for season-only rules: `Season.on()` is true on shard `shardSeason`; `Season.usefulMinerals()` gives Z, L, U, K there and nothing elsewhere.
- `ExpansionPlan.newMineral` takes the list (`useful` in the claim context): where it is set, a new mineral outside it adds nothing. This also applies to the "very strong pair" test for a room beside one of ours.
- On the main world nothing changes: every mineral we do not dig yet counts, as before.
- Listed in `docs/seasons/season-12.md` under season-only code, to be removed at season end.

## What it does not do

It does not give up E4S21, and it does not weigh one useful mineral against another. A second source still outweighs any mineral.

## Tests

`test/expansion/ExpansionPlan.test.ts`: three lines in "adds for a mineral we do not dig yet ...".
