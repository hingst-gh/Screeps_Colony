# 0151: A started road does not hold a far source

## What was seen

Tick 75790492. The source at 4,37 in W27S23 was worked from W29S22,
112 tiles away: four creeps made for 4,400 energy, 74 brought home, a
forecast of 1.3 times its cost (1.5 is asked of a new source). W26S23
is 66 tiles from the same source and said: "left to our colony
W29S22, which works it or is nearer".

## Cause

One rule said a colony that has started a road to a source never
gives it up to a sister. W29S22 had placed the first sites of a road
with 11,700 energy still to build, and that was enough to hold the
source against a colony little more than half as far away.

## What changed

`OutpostPlan.holds`: a finished road still holds a source. An
unfinished one holds it only while its colony is at most
`REMOTE_ROAD_HOLD_FACTOR` (1.5) times as far as the sister. Both
colonies work the answer out the same way, from the distances and the
energy of road left (`road.left`):

- the nearer colony no longer stands back, and weighs the source
  against its other candidates;
- the far colony hands it over when the nearer one works it, or is
  looking for another source that would pay from there.

If the nearer colony has no room for another source, the far one
keeps it.

## Expected live

W26S23 takes the W27S23 source when it has a free place (it wanted 4
and the unused-energy rule held it at 2 at the time), and W29S22's
crew for it is then moved to its other sources or taken apart at the
spawn by the existing surplus rule. W29S22 looks for a nearer third
source.

## Limits

The road sites already placed toward the source stay and are not
built further by W29S22. Not seen live.
