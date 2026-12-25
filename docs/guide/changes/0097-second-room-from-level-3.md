# 0097: A second room from controller level 3

## What changed
A colony may found another once it has controller level 3 and 800 spawn
capacity. Before, it had to wait for level 4 and 1,300
(`EXPAND_PARENT_LEVEL`, `EXPAND_PARENT_CAPACITY` in `src/config/Tuning.ts`).
Every other condition stands: a free room limit on the account, no
serious threat at home, the room on the agreed list, CPU for one more room.

## Why
The league urged us to grow while the respawn walls stand (they drop on
2027-01-11), and the account may own four rooms while it owns one. A
claimer costs 650 energy, which level 3 can pay. The old limit was set
so that settlers would be full size, but smaller settlers arriving
12,000 ticks sooner do far more.

## What the simulator showed
Same room, level 3 at the start, a free two-source room next door,
16,000 ticks with fatigue on:

| | claim | new spawn stands | parent at level 4 | upgraded + built, both rooms |
|---|---|---|---|---|
| level 4 and 1,300 | 13,534 | 15,041 | 10,610 | 300,522 |
| level 3 and 800 | 707 | 2,054 | 13,128 | 392,820 |

## What to watch live
The parent reaches level 4 later, because its spawn also makes the
settlers. If the home room falls behind on its tower or ramparts while
it raises the new room, raise the limit again or hold settlers back
while a tower is still to build.
