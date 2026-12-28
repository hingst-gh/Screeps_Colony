# 0207 Siege: the squad gathers inside the gap before it walks on

## Why

In the practice match against our own level 5 room the first wall fell,
and the next wall stood 19 tiles further in. Before change 0205 the
squad walked there through the gap one creep at a time and lost eight
of nine. Since 0205 it judged that walk, found it could not be healed
in single file, and went home whole. Safe, but it never won.

The owner's rule for all squad tactics is that creeps do not go in one
at a time. At the border the squad already forms up before it fights.
At a fallen wall it did not.

## What changed

When a wall has fallen and the next thing to break is a walk away (more
than five tiles), the squad gathers first. Each creep gets a tile of its
own on the far side of the gap, toward the next wall, off the gap itself
and not beside a wall. Healers keep healing. If the defender builds a
rampart back into the gap, a wrecker beside it takes it down again.

Only when everybody stands on a tile is the walk judged, and now for a
block: three healers beside the creep that is hit, where a file has two.
For the squad of the practice matches that is 1,100 healed a tick
instead of 900.

The squad still goes home whole when it cannot win:

- If even a block cannot heal the walk, nobody goes through the gap.
- If a creep falls below half its hits while gathering
  (`SIEGE_MUSTER_ABORT`).

Where there is no room inside the gap for the whole squad (two walls a
couple of tiles apart), or the squad is not gathered after 40 ticks, it
does not gather. The walk is then judged as the file it will be, as
since change 0205.

Nothing changes at home: the squad is the same size and is asked for at
the same lowest priority.

## Checked

A new test in the simulated world: an outer wall far from an inner ring
with a fed tower. The squad breaks the outer wall, gathers inside within
five tiles of each other, walks on, wins and loses nobody. Without the
change the test fails, because nobody gathers. A unit test covers the
block judgement. The two-ring test (walls three tiles apart) still
passes: no room to gather there, so it walks on as before.

## Not known yet

The lone creep with CLAIM that blocks a safe mode is not part of this:
in the new test world two of them walked under the tower alone and
died, with or without this change. That is a fault of its own, not
fixed here.

Whether the squad stays a block on the walk itself. It starts gathered,
but the walk is steered by the same rules as before. The practice match
against the level 5 room is the check. The numbers (half hits, 40
ticks, three healers beside) are starting values.
