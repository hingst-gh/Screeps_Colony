# 0217: The keeper comes sooner for boosts, and every compound gets a first load

## What was seen

A practice siege in the Sim Lab with empty labs (level 8 home, 10,000 of each compound in stock). The siege asked the labs to load ahead for seven creeps and five compounds at tick 71 (change 0214).

- **Nothing was loaded for 630 ticks.** The room had no keeper alive. Its wish stood at spawn priority 35, behind everything a busy level 8 home makes; the keeper was started at tick 643 and worked from 732.
- **One compound never came.** The keeper filled the labs one after the other: ZO to 3,000 with its energy, then ZH, then LO. When the first creeps took their ZO, that lab was topped up again before the last lab had anything. GO never reached a lab, every creep lacked it, and the labs gave the first creep up at tick 1,273.

## What changed

- **The keeper is ordered sooner while boosts wait.** With creeps waiting at the labs, or labs being loaded ahead for a squad: spawn priority 47, ahead of new remote crews (45, 46) and upgraders, behind miners, haulers, builders and reservers. Under attack with defenders waiting at the labs: 94, just behind the defenders. Otherwise 35 as before.
- **Every compound gets a first load before any top-up.** The keeper's lab moves are ordered: labs to be cleared, then a first load for each lab that holds none of its compound, then energy for each lab short of it, then topping up. A keeper load is 1,000, so five compounds stand in the labs after five rounds.

## What it costs

One keeper of up to 30 parts takes 90 spawn ticks; while boosts wait it is made ahead of a remote crew's replacement, once in 1,500 ticks.

## Files

- `src/labs/LabPlan.ts`: order of the boost moves
- `src/processes/colony/TradeProcess.ts`, `src/config/Tuning.ts`: `SPAWN_PRIORITY_KEEPER_BOOST`, `SPAWN_PRIORITY_KEEPER_DEFENCE`
- `test/labs/LabPlan.test.ts`: one test

Built ahead: no labs stand live yet.
