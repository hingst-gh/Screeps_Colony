# Change 85: a half-dead wrecker keeps its orders

Built ahead. Not seen live: no siege has been run, and none starts
until the owner names a room with `besiege`.

## What was wrong

A creep's parts die from the front. A wrecker of 25 WORK and 25 MOVE
has no WORK part left once it is below half its hits.

The squad sorted its creeps into wreckers, healers and ranged fighters
by the parts still alive. So a wrecker below half its hits was none of
the three and got no orders at all. That is exactly the moment it is
meant to step back and be healed (the rule "swap below 50%"), and that
rule therefore never ran. In a withdrawal such a wrecker stood where
it was while everybody else walked out. In the simulator one was lost
that way, under a tower and a defender of 25 ATTACK in the rampart
beside it.

## What happens now

- Creeps are sorted by what their body was built with.
- A wrecker below half its hits steps back to a tile behind the
  healers, where they reach it, and returns at 90%. Before, the rule
  would have sent it to the tile where the squad came in, which can be
  out of the healers' reach.
- When the squad leaves, it leaves too.

## How it was checked

A new unit test: a wrecker at the wall at 40% of its hits is ordered
back to behind the healers, and to the way out when the squad leaves.
The eight runs against a defender in the ramparts (`STRESS2=1`) now end
with nobody lost; before, the two with a tower lost one creep.

All 762 tests pass, and the build succeeds.
