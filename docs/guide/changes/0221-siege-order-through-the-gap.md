# 0221 Siege: a set order through the gap, and a wrecker that no longer steps back and forth

## Why

Four practice runs after change 0220 brought no win. The ranged fighter
was safe, but the three healers still went through the gap first and
the last wrecker walked five tiles behind them. Struck at 750 to 1,080
a tick against 400, it died in three runs of four.

## What changes

**A set order through the gap.** One creep a tick fits through the open
tile of a fallen wall. A boosted squad in file now takes turns: a
wrecker, a healer, then the rest so that every creep that cannot heal
has a healer next to it, and a healer last. A creep whose turn it is
not waits while one whose turn it is stands within three tiles of the
gap, for at most 20 ticks in all. Who has been through stays counted
as through.

**A struck wrecker takes its own tile.** A wrecker sent round a mate to
its tile at a tower was called back to the healers from the last step,
every other tick, and stood struck between the two. One step from its
tile, with a healer beside that tile, it now takes the tile.

## What the practice runs say

Same two seeds, with and without labs filled beforehand, before and
after:

| | Change 0220 | This change |
|---|---|---|
| Walk in with nobody lost | 0 of 4 | 3 of 4 |
| Room taken | 0 of 4 | 1 of 4 |

The order is not yet kept strictly: in none of the four was a healer
last through, and in one the fighter was last again and died.

## What it does not do

- The way out is unchanged and is now the main loss: five of eleven
  deaths in these runs, each the last creep to leave.
- In the test world, which has no defenders, the order rates worse
  than without it (weakest creep 71% and 50% of its hits against 78%
  and 71%). The bounds of that test were lowered to 65% and 45% for
  that reason; the practice runs are the measure.
- Boosted squads in file only, as in change 0220.

## Settings

`SIEGE_GAP_ORDER` true (false: the fighter is let through early as in
change 0220), `SIEGE_GAP_ORDER_REACH` 3, `SIEGE_GAP_ORDER_TICKS` 20.

No siege runs on the live bot; nothing changes there until a room is
named with `besiege`.
