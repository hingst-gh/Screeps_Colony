# 0172: A mostly made siege squad is finished first, and leaves by its oldest creep's clock

## Why

The Sim Lab replayed change 0171. The room no longer starves while a squad waits. But the squad still did not march:

- 11 of 12 creeps stood from tick 4567, lacking the third wrecker.
- For the next 300 ticks all three spawns made the room's own remote haulers, remote miners and haulers. Siege creeps are asked for at priority -10, below everything.
- When the "stopped growing" rule fired, the oldest creep had 515 ticks left, too few to go. The squad came home: 60,000 energy for nothing.

## What changed

`SiegeProcess`:

- **Finishing.** Once two thirds of a squad stand (`SIEGE_FINISH_SHARE`), its remaining creeps are asked for at priority 46.5 (`SIEGE_FINISH_PRIORITY`): ahead of the replacements for remote miners (46) and remote haulers (45) and of upgraders, behind everything the home room runs on (its own miners 80, haulers 70, builders 50, reservers 49, a remote miner that is missing 52, defence 95). Reinforcements for a squad waiting next door are asked for the same way. The first two thirds stay at -10.
- **The oldest creep's clock.** While gathering, the oldest creep's life to spare (beyond the walk and 600 ticks of work) is watched. With less than 150 to spare (one more creep's making time) a squad short only of wreckers, with two thirds of them, goes at once. With none to spare the squad as it stands cannot go, and it comes home without waiting for the 1,500-tick limit.

## The trade

A remote crew's replacement may come up to 150 ticks late for each of the last creeps of a squad (four creeps of twelve). A remote source keeps filling its container meanwhile; the loss is small. A squad paid for and never used was 60,000 energy each time.

## Checks

- The gathering test now has three cases: last wrecker never comes (goes after 300 quiet ticks), last healer never comes (home, rests), and last wrecker never comes with an old first creep (goes at once, "its first creeps cannot wait for another to be made"). It also checks the priority asked before and after two thirds stand.
- Siege tests: 138 pass. Stress sets: 24 of 48 rooms taken, none lost.

## Limits

- Not yet replayed in the Sim Lab.
