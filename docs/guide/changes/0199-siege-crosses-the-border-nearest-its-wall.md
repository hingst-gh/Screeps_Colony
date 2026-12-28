# 0199 Siege: the squad crosses the border nearest its wall

## Why

The replay of change 0198 showed the ranged fighter in its place and
nobody lost, and still no wrecker ever worked at the wall. The trace
shows why. The squad met in the room to the north and walked in where
the path to the middle of the target room took it, around x 6 to 10.
The wall it meant to break stands at 21,6. From its crossing the squad
walked sixteen tiles along the top edge, eight of them through a passage
one tile wide, under two towers doing about 700 a tick. In single file
at most one healer stands beside the creep in front. The leading wrecker
came out of the passage alone, was hit, fell back into the passage, and
after 24 ticks the squad went home.

The border is open right above that wall. Four steps, on open ground.

## What changed

- When the scout's look is judged, the bot works out, for each border of
  the target room, the tile just inside the exit that is nearest on foot
  to the wall it would break first (`EntryScore.doors`, kept in
  `op.doors`). Walls and ramparts are not walked through. Of equally
  near tiles it takes the straightest, then the one with the most open
  ground around it.
- A squad that goes in with nobody inside yet walks to that tile, so it
  crosses the border there. Creeps that join later come in where the
  squad did, as before.

## Checked

- On the ground of that self-play room: the door for the wall at 21,6
  is at x 22 to 26 on the top edge, four steps from the wall, and not in
  the passage.
- In the simulated world with a real path search: a base in the south of
  its room is entered at y 40, beside it. Without the change the squad
  comes in at y 1.
- 973 tests pass. Stress tables unchanged: 23 of 48 rooms, no creep
  lost.

## Not known yet

Whether the squad now breaks the level 5 and 6 walls in self-play. And
a passage one tile wide under heavy fire is still something this squad
cannot hold where there is no other way in: that case should be refused
beforehand, and is not yet.
