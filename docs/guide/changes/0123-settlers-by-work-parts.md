# 0123: A room without a spawn gets settlers by WORK parts, and first

## Why
W26S21 was being built by three settlers from W26S23, a parent that
is itself new and can only afford workers with one WORK part. Its
spawn site rose by about 4 energy a tick while 2,400 energy lay on
the ground, and the first crew was about to die of age. The owner
asked how the room would get its spawn.

## What changed
- For a room without a spawn the parent keeps as many settlers as
  carry 12 WORK parts between them (`SETTLER_WORK_PARTS`), at least 3
  and at most 8 (`SETTLERS_MAX`). A strong parent still sends 3; a
  weak one sends more small ones. Once the room has its spawn the
  number is 3 again.
- Their place in the parent's spawn queue: while fewer than 3 with
  enough life left are in the new room, just ahead of the parent's
  own pioneers (61); otherwise just ahead of its builders (51). It
  was 47, behind both, so a parent with unused energy made up to 16
  pioneers of its own first.

- Settlers for a room without a spawn come from the colony that gets
  the most work there: the WORK parts of its workers times the life
  they have left after the walk. So home, with a 1,300 spawn six rooms
  away, sends them instead of the new neighbour with 550. Miners
  still come from the nearest colony.

## Limits
Idle haulers of a neighbour are not lent to the new room.
