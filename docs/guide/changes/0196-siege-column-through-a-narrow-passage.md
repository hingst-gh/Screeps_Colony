# 0196 Siege: a column through a narrow passage

## Why

In self-play a level 8 squad went into a level 6 room whose only way
from the door to the wall was a passage two tiles wide, then one. For 25
ticks it stood in that passage under two towers, six tiles from the
wall, and left without a blow struck.

The squad's rule was to arrive as one block: no healer nearer to its
place than the furthest wrecker, no wrecker nearer than the furthest
healer. In a passage one tile wide a squad of nine is a column nine
tiles long and cannot be shorter, so each kind waited for the other's
rear. An earlier fix let the healers go for a moment at each jam, which
made the squad creep, and let a healer walk to the wall alone.

## What changed

- After the first jam (the wreckers come no nearer for 4 ticks) the
  squad marches as a column until its wreckers are at the wall. A
  difference of one tile for each creep of the squad is allowed
  (`SIEGE_COLUMN_SHARE`).
- In a column a wrecker stays at the head. Healers and ranged fighters
  do not pass the leading wrecker.
- A wrecker still waits for a healer that is close behind it while
  towers fire, so nobody leads alone.
- In the open nothing jams, and the squad arrives as one block as
  before.

## Checked

- New test in the tight test world (creeps cannot share a tile): a
  passage two tiles wide, then one, 18 tiles long, one tower. Before:
  the squad pulled back out of the passage. Now it is at the wall and
  working within 70 ticks, takes the tower and the spawn within 100, and
  loses nobody.
- All 967 tests pass. The three stress tables are unchanged (23 of 48
  rooms taken, no creep lost).
- Not yet rerun in self-play. Nothing here runs until a room is named
  with `besiege()`.
