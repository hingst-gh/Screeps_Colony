# 0212 Siege: the walk through a widened gap is switched off

## Why

The practice match of change 0211 against our own level 5 room went as
planned up to the gap: the first tile fell, the fighter stayed put, the
tile beside it fell 105 ticks later, and the defender had not built the
first one back. The gap was two tiles wide.

Then the squad went through, and not side by side. It walked down two
columns in a string with a healer at its head. The towers took that
healer (990 to 1,140 a tick against 500 to 700 healed). On the way out
the healers left first and the last wrecker died unhealed. Seven of nine
came home. Before the widening was built, all nine did.

So the plan's assumption is wrong where it matters: a wide gap does not
make the squad walk as a block. The rules that steer it were written for
standing at a wall, not for a long walk under fire.

## What changed

Widening a gap and walking through it is switched off
(`SIEGE_WIDEN_GAPS: false`). A walk that cannot be healed in single
file sends the squad home whole after the first wall, as it did before
change 0210. The widening code and its tests stay, behind that one
switch, for when a squad can walk in formation.

## Checked

Two tests in the simulated world: with the switch off the squad breaks
one tile and comes home with nobody lost; with it on, the earlier test
of 0210 still passes. 988 tests pass.

## What it would take to win there

Two things, neither built:

- Walking in formation: wreckers in front, a healer beside and behind
  each, the same order kept on the way out, the rear never left behind.
- More healing than this squad has. At the far wall the squad's own
  reckoning was 1,950 damage a tick, towers and defenders together,
  against eight healers' 2,400 only if every one of them stood beside
  the creep that is hit.
