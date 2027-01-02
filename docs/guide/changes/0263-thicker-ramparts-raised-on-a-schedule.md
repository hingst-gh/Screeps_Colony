# 0263: Thicker ramparts at levels 4 to 6, raised on a schedule

The owner lifted the hold on rampart changes ("go for whatever walls
are the best"). This is the first part: the design that won in every
tested room, and the means to have it standing before the area's walls
come down on January 11.

## 1. What the tests said

Sim Lab, `/simlab/scenarios/walls-rooms/`: three level 5 rooms and one
level 7 room, a squad of three wreckers, five healers and one ranged
creep, no safe mode, every design given the same energy. Ticks until
the squad was inside:

| design | room A, level 5 | room C, level 5 | room D, level 5 | room A, level 7 |
|---|---|---|---|---|
| today's line | 73 | 61 | 136 | 424 |
| checkerboard of walls | 141 | 119 | 138 | about 980 |
| the same line, thicker | 210 | 165 | 243 | about 1,020 |
| notches in front | 264 | 223 | 155 | not in 1,550 |

Thicker ramparts are the only design that beat today's line clearly in
every room, and they need no new layout. Notches were best in two
rooms and barely better than today in room D. They are not built yet:
first it has to be understood what in room D's ground undid them.

## 2. What changed

- `RAMPART_HITS` at levels 4, 5 and 6: 175,000, 525,000 and 1,750,000
  (1.75 times the old numbers, the ratio tested at level 5). Levels 7
  and 8 are unchanged. At war, and in peace with 40,000 stored in an
  open room, the goal is still 3 times that.
- `RAMPART_KEEP_SHARE` 0.95: a rampart is raised again once under 95%
  of its goal. It was 80%, and since a builder raises one load at a
  time, a line in peace stood at about four fifths of its goal.
- `src/defense/WallPace.ts`, used by `BuildProcess`: a line under its
  goal in a room that is open, or opens on a date within 21 days, gets
  a schedule (`colony.pace`): from what it holds now to the goal in a
  straight line, done when four fifths of the time until the opening
  has passed. While the line is behind and no site is open, builders
  get a lower storage floor (`DutyOptions.floor`): half the level
  under which upgrading waits, never under 2,000.

## 3. Why a schedule

Read live at tick 75919723: the four lines held 381,000 to 600,000 at
their weakest, with 11,600 to 55,000 in storage. Workers leave storage
alone under half the reserve (20,000 at level 6), so in three rooms
the one builder raised the line from the source containers only, 80 to
160 hits a tick. The whole shortfall to the new goal is 375,000 to
527,000 energy a room, about 4 a tick over the time left. That comes
out of upgrading, roughly a sixth of a room's points until the line
stands. The schedule takes it evenly and stops by itself: once the
line is ahead, the usual floor is back.

## 4. Not covered

- Notches (see above).
- The line around sources starts once the main line holds its share of
  the goal, so it starts later than before.
- The sending of energy from storage on the schedule is tested in one
  simulated room; the lines' real pace has to be read live.
