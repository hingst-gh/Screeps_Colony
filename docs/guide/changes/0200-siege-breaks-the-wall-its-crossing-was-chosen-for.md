# 0200 Siege: the squad breaks the wall its crossing was chosen for

## Why

Change 0199 chose where to cross the border from the wall the squad
would break first. The replay showed the two pointing at different gaps
in both practice rooms. The crossing was chosen when the scout's look
was judged; the wall was picked afresh once the squad stood inside, and
with two gaps scoring nearly the same it came out as the other one. One
squad stood 280 ticks in a passage it should never have entered, the
other lost its ranged fighter.

## What changed

The wall the crossing was chosen for is kept (`op.aim`) and is the
first wall the squad goes for after entering, as long as it still
stands. Later walls are chosen as before.

## Checked

- The crossing test now also checks that the first wall in the squad's
  plan is the one the door was chosen for. That world has one wall
  only, so the test cannot fail on the old code: the replay is the real
  check.
- 973 tests pass. Stress tables unchanged: 23 of 48 rooms, no creep
  lost.

## Not known yet

Whether a wrecker now works at the level 5 and 6 walls in self-play. A
squad that stands in a passage under fire for hundreds of ticks without
leaving was seen once and is not explained.
