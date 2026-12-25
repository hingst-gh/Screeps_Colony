# Change NN: goods moved between factories

Built ahead on 2026-12-24. Needs two rooms with terminals and a
factory that an operator has given a level, so level 7 and a power
creep at the earliest.

## What changed

A factory makes the higher goods of one level only, and each needs
parts from elsewhere: bars of minerals its room does not dig and goods
made at lower levels. Share now sends those parts. A factory with a
level is stocked for five batches of each part its level's recipes
need. The giver is the room that can best spare the part: a room whose
own factory uses it keeps ten batches, and bars are given only above
the 2,000 a room keeps. One send per giving room every 100 ticks; a
room under attack neither gives nor receives goods.

## Why

Without it a level 2 factory sits idle unless its own room happens to
hold everything, and the first goods (alloy, wire, cell, condensate)
are kept unsold for a factory that never receives them.

## Limits

- Parts no room of ours holds are not bought.
- No test runs a real send (the simulator has no terminal network);
  the choice of sends is tested as a plan.

## Where

`src/trade/SharePlan.ts` (goods step), `ShareProcess` (factory level
per room), `Tuning.SHARE_GOODS_BATCHES`.
