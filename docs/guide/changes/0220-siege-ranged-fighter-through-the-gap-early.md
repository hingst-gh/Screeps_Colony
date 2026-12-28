# 0220 Siege: the ranged fighter goes through the gap early

## Why

The practice match after change 0219 was the first in which a boosted
squad took our level 5 practice room: spawn and both towers down, six of
seven creeps home. A second run of the same code lost three creeps and
came home.

In both runs the ranged fighter died the same way. When the first wall
fell it stood on the far side of the one open tile. Everybody else went
through before it, all three healers among them, and it followed two
tiles behind the nearest healer. Towers aim at the creep that is healed
least: 690 to 1,080 a tick against 392, and it was dead nine ticks
after it stepped through.

## What changes

Where a boosted squad goes through the gap of a fallen wall in file,
the ranged fighter goes early. Once two creeps are through, the others
on the near side wait until the fighter standing at the gap has taken
it, for at most 12 ticks. It then walks in the middle of the file with
healers on both sides.

Placed in the test world exactly as in the match, the fighter fell to
57% of its hits before and stays above 85% now. The weakest creep of
the squad on that walk is at 71% (60% before).

## What it does not do

- It does not apply to an unboosted squad. Such a squad is let through
  in file only under light fire, and there the few ticks of waiting
  cost more than the order gains: a test squad of nine that took its
  room alone needed a second squad with the rule on.
- It does not apply where the squad gathers inside the gap, or where
  the gap is being widened.
- The last creep on the way out is not covered. In the second practice
  run a wrecker left last and died on the gap tile. Still open.
- Four other rules were tried first and dropped, because each made the
  walk worse in the test world: a healer held back as the last of the
  file (measured three ways), and a healer that does not step away
  from a creep behind it.

## Settings

`SIEGE_FIGHTER_EARLY` 2 (creeps through before the rest wait; 0 is
off), `SIEGE_FIGHTER_EARLY_REACH` 2 (the fighter must stand this near
the gap), `SIEGE_FIGHTER_EARLY_TICKS` 12.

## Tests

`test/siege/process.test.ts`, "walks on from the first wall of the
practice room as one body", now in two forms: as the creeps come, and
placed as in the match. The second fails with the rule off.

No siege runs on the live bot; nothing changes there until a room is
named with `besiege`.
