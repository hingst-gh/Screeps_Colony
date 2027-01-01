# 0253 Siege: a squad that cannot walk to any wall goes home

## Why

Practice sieges from a level 8 home against a second practice room of
ours at level 5. Its entrance from the squad's side is a pocket of a
few tiles, closed by three ramparts. Eight squads of eight went in,
stood in that pocket for up to 700 ticks, did no damage, and lost one
to six creeps each to defenders in the ramparts.

The wall the squad was sent for lay in the far corner of the room and
cannot be walked to from the pocket at all. Nothing checked that: the
list of walls says which is cheapest to break, not whether the squad
can get to it from where it came in.

A second fault showed in the same room. A squad's only wrecker stood
on an exit tile because the row inside was full, and the border
carried it back out. The squad counted no wrecker in the room and went
home, with nobody hurt.

## What changes

- On entering, before any wall has fallen, the squad takes the first
  wall on its list (the first 20 are looked at) that it can walk to
  from where its leading creep stands. If there is none it goes home
  at once, and says "no wall can be walked to from X,Y, where the
  squad came in".
- A wrecker of the squad that stands on the border just outside the
  room still counts as a wrecker.

Planning is not changed. Which wall the squad is sized for, how big it
is, and whether it is boosted are as before.

## What the practice runs say

Against the pocket room, three runs: the squad is in the room for
about 40 ticks, leaves, and all eight or nine come home. Before: one
to six killed each time.

Against the two other practice rooms, four runs: nothing is worse than
before. One of them took both towers and the spawn with eight of nine
home, where the same match before this change left with three killed
and nothing taken; the first 100 ticks of the two are the same, so
this may be luck in the later fight and not this change.

## What was tried and taken out

Four versions that judged walls from the squad's own border while
planning, or refused the siege beforehand, were run in practice and
dropped. The wall the plan names only sizes the squad; on arrival the
squad takes the wall nearest its own border. Refusing because the
planned wall cannot be reached stopped sieges that work. Planning for
the pocket's own ramparts sent squads that broke them and were then
lost inside the base.

## What it does not do

- The pocket's own ramparts are not among the walls the squad looks
  at on entering, so it goes home where it could have broken one.
  Given what happened to the squads that did, going home is the
  better result for now.
- A squad that has left a room after a wall fell can still have creeps
  standing by the gap (four stood 650 ticks in one practice run). Not
  looked at yet.
- No creep is kept off an exit tile when the row inside is full.

## Tests

One new unit test: which borders a wall can be walked to from at all.
The full suite passes (see the pull request for the count), and the
three stress tables are unchanged: 4 of 24, 3 of 8 and 16 of 16 rooms
taken, no creep lost.
