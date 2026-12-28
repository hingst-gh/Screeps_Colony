# 0205 Siege: the walk to the next wall is judged, and a hurt creep is not kept waiting

## Why

The two faults that still lost creeps in the practice matches against
our own rooms.

1. Level 5 room. The first rampart fell without loss. The next wall
   stood seventeen tiles further in. The squad went through the one-tile
   gap in single file, healers first, spread out, and two towers at
   short range did 900 to 1,140 a tick to one creep at a time. In file
   only two healers stand beside the creep that is hit; the squad mends
   about 900. Eight of nine died.
2. Level 6 room. The squad worked at the wall for 227 ticks. Then a
   melee defender in the ramparts and both towers took a creep at 1,200
   a tick while about 900 was healed. The squad's rule gives a struck
   creep up to eight ticks to "close up" to its healers before the fight
   is judged lost. A creep at half health does not have eight ticks.
   Three died before the squad left.

## What changed

- After a wall has fallen, the walk to the next wall is judged before
  it is made (`SiegeProcess.walkOn`): the worst tower fire on the
  straight line there, against what the squad heals in file (two healers
  beside, the rest at a third). If one creep would lose more than half
  of the weakest body's hits on the way (`SIEGE_WALK_ON_HITS`), the
  squad goes home whole, you are told why, and no squad goes in there
  again for 20,000 ticks. A next wall within five tiles is not judged.
- Time to close up is given only to a struck creep with at least 60% of
  its hits (`SIEGE_CLOSE_HEALTH`). Below that the ticks count toward
  leaving, as if there were no healers near.

## Checked

- New unit tests for both: the walk in the self-play room is refused
  (17 tiles, 900 mended in file), far or absent towers and a wall five
  tiles away are not; a creep at half health under fire makes the squad
  leave after three ticks, a healthy one closes up.
- The first version of the walk rule refused any walk under more fire
  than the file heals. It stopped three squads in the test worlds that
  cross seven tiles to a tower without loss, so the rule now counts
  what one creep loses over the whole walk.
- 979 tests pass. Stress tables unchanged: 23 of 48 rooms, no creep lost.

## Not built

Going home whole is the safe answer, not the winning one. Winning needs
the squad to form up again just inside the breach and advance as a
block, or a gap two or three tiles wide. And at level 6 the wall
outlasted the squad because the squad took 1,070 ticks to make at the
lowest spawn priority: nothing yet checks, at the moment of marching,
that the oldest creep still has the ticks the wall needs.
