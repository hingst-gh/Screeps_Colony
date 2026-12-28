# 0195 Siege: wall repair measured from the work really done

## Why

In a self-play run a level 8 squad stood at a level 6 wall for 25 ticks,
took 340 hits off it in all, and left. Its note said a second entry
"cannot be done: the defender repairs the wall as fast as it is broken".
The defender had not repaired that much. The squad had hardly worked.

The squad measures the defender's repair as "what our wreckers take off
the wall, less what the wall lost". It counted every wrecker standing at
the wall at the end of the 25 ticks as having worked all 25. Wreckers
that arrived late, stepped back to their healers or were busy elsewhere
were counted as work done, and the missing damage was read as repair.

## What changed

- The squad adds up the wall damage it orders, tick by tick, and measures
  repair against that sum.
- The measurement is believed only when the wreckers worked at least half
  of the time. Otherwise the earlier estimate stays.

## Checked

- New test: one wrecker at the wall, two still walking. Before, the squad
  measured 1,950 hits of repair a tick on a wall nobody repaired; now 0.
- All 966 tests pass. The three stress tables are the same as on main
  before the change (23 of 48 rooms taken, no creep lost).
- Not yet rerun in self-play. Nothing here runs until a room is named
  with `besiege()`.
