# 0177: One more remote source is judged by the crews as they really are

## Why

Live check at tick 75808012: W26S23, one spawn, took back the source in W27S22 and now runs three remote crews with its spawn 90% busy. Standing wishes may plan 70% of the spawn's time (`SPAWN_BUSY_MAX`).

The count of crews the spawn can carry was: free time without remote work, divided by a usual crew (a miner and three haulers). That figure sat between 2 and 3 and touched 3 for a moment, so a third source was taken. A source held is kept, so it stayed. The real crews are bigger than the usual one: the far source has four haulers, and the reserver is not in the usual crew at all.

## What changed

`OutpostsProcess`: the spawn's time is now counted two ways, and the smaller holds.

1. As before: usual crews into the time the room's own creeps leave.
2. New: the sources held, plus the usual crews that fit into what is left after the remote crews as they are really wished for (`SpawnReport.plannedRemotes`: miners, haulers, reservers).

A source already held is still not given up by this count; the payback rule decides that. W26S23 keeps its third source, which has brought 2.2 times its cost. It will not take a fourth the same way.

## What to watch

- W26S23's spawn at 90%: upgraders are made after remote crews, so watch that its upgraders are still replaced and its storage does not pile up.
- `explain("Outposts ROOM")` now reports the smaller count.
