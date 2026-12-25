# 0088: Siege squads go through two rings of wall and keep healers beside wreckers

Nothing changes in the live bot: the siege code runs only after the owner
names a target with `besiege("ROOM")`.

## What was wrong

Stress runs against a room with two rings of wall showed three faults.

1. **The squad broke walls that led nowhere.** After the outer ring had a
   hole, the plan sometimes chose the next outer tile instead of walking
   through the hole to the inner ring.
2. **Healers walked ahead of the wreckers.** A healer's standing tile could
   be nearer to a tower than the wall the wreckers were breaking, so the
   healer drew the fire and the squad pulled back.
3. **Wreckers outran their healers.** On the way in a wrecker could be
   several tiles from any healer while a tower was firing, and the squad
   then withdrew on the approach because healing "fell behind".

## What changed

- `EntryScore.layers` counts, for every tile, how many walls lie between it
  and the towers and spawns. Only walls of the innermost layer still
  standing in the way are offered as ways in.
- Healer tiles are kept only where they are no nearer to a tower than the
  wreckers' tiles.
- A wrecker walks on only when a healer is beside it, or no healer is
  within three tiles, or no tower can fire.
- New setting `SIEGE_HOLD_MARGIN` (1.5): the squad holds its ground to
  shoot down defenders only if the creep they hit lasts one and a half
  times as long as the kill should take. Before, the margin was 1, and
  with the squad now tighter that cost a creep in one test fight.

## Checked

- New test: a room behind two rings with one fed tower is taken with one
  tile broken in each ring, no pull-back and nobody lost.
- Stress table (16 rooms, one or two rings, towers aiming at the nearest
  or at healers): 14 won with no creep lost. In the other two the siege
  judged the room not worth entering, sent only its drain pair, found the
  tower refilled as fast as it fired, and went home to wait; no creep lost.
- All tests pass.

## What it means for our own defence

The same squad is the attacker in `test/combat/Assault.test.ts`. With the
tighter squad, an unboosted four or seven now breaks a **level 4 room at
peace-strength walls with no defenders yet** (78 and 51 ticks, nobody
lost). With war-strength walls it is still turned away, and levels 5 and 6
hold as before. That test and the note at the top of
`attack-test-levels-4-6.md` were updated to say so; the tables below the
note are from before this change.
