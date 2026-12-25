# 0084 Remote crews come before creeps that only spend spare energy

## What was wrong

Found by the bug hunt thread in a long simulator run. A colony with
unused energy orders roaming upgraders to spend it. Their spawn time was
counted as time the colony needs, so the remote sources were told "its
crew needs 13% of the spawn's time and 12% is free" and their miners
were not replaced when they died. Less income did not free the time
again, so the colony stayed there. The rule in `OutpostPlan.staffing`
also refused a source that was already being worked, though its comment
said such a source always keeps ordering replacements.

## What changed

- `SpawnReport.plannedWithoutRemotes` leaves out the jobs listed in
  `SpawnReport.OPTIONAL` (the roaming upgraders). This measure also sets
  how many remote sources a colony looks for (note 0082).
- `OutpostPlan.staffing`: a source with a miner or hauler alive keeps its
  place even when time is short. Only a source nobody works yet is
  refused for lack of spawn time.
- The keeper room test no longer depends on the hunter's age.

## Why

Income first: the spenders exist only because there is energy to spare,
so they must never push out the creeps that bring energy in. The spawn
queue's own priorities still decide who is made first each tick.

## What to watch live

`explain("Outposts ROOM")` should no longer show "no time left" for a
source that has creeps. If the spawn turns out too busy for upkeep, the
roaming upgraders are the ones to wait, which the queue's priority does.

## Not seen live yet

The fault needs spare energy and remote sources at once; it showed in a
simulator run at level 7.
