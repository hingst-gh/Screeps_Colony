# 0217 Siege: nobody walks away from the creep behind it

## Why

With change 0215 the boosted squad did its work at the first wall of
our level 5 practice room: all three wreckers at it, 300,000 hits gone
in 47 ticks, no damage taken. Then it lost four of seven creeps without
reaching the next wall.

It came through the gap, one tile wide, and walked on as a string: the
three healers in front, the wreckers after them, the ranged fighter
last. At one point the head was eleven tiles from the gap and the tail
five. The defender's towers fire at whoever has least healing in reach,
and that was the tail: 690 to 1,170 a tick against 192 to 792 healed.
The fighter died on the way out. The second entry lost a wrecker on the
same walk, and on the way out a healer and a wrecker, with the healers
already past the gap.

Every creep of a squad walks at the same pace. Whatever hole opens in a
file at a gap stays open for the whole walk.

## What changed

**While a squad marches as a column, and on its way out, a creep takes
a step toward where the squad is going only if a mate that is further
from there stands beside it, or none is further.** A file then has no
holes: the head cannot leave the tail, and on the way out the first
ones cannot leave the last, who are the ones under fire. When nobody is
held up the whole file moves at full pace.

Left free: the last two steps to a creep's own tile, and a hurt creep's
step back to the healers. If the squad as a whole has come no nearer
for four ticks, the rule rests for a tick, so odd ground cannot hold a
squad for good.

It applies only where a squad is a file. On open ground the squad
already arrives as a block by older rules, and holding it there as well
lost two fights in the battle model against melee creeps that come out
at the healers.

## What the test world says, and what it does not

The test world's towers can now aim as our own defence does: all at the
creep that loses most, damage less healing in reach ("exposed"). In the
rebuilt practice room, against those towers, the weakest creep on the
walk from the first wall kept 68% of its hits; as a string it fell to
53%. The squad takes the room there without loss either way, because
that world has no defenders, no builders and nobody mending the first
wall behind the squad. Whether the squad wins the real practice match
is for the next replay.

## Tried and not kept

- The same rule everywhere, open ground included: better on this walk
  (78%), but two fights in the battle model turned.
- Counting boosts when deciding whether to gather the whole squad just
  inside the gap (change 0207 refuses that where the towers do more
  there than the healers mend from outside): with boosts counted the
  squad gathered inside, and the first creeps through took the fire
  while the rest came in. One creep lost in the test world. The refusal
  stays as it is.

## Settings

`SIEGE_LEASH` (on) and `SIEGE_LEASH_FREE` 2 in `Tuning.ts`.

## Where to look

`leashed` and `go` in `SquadBrain.policy`. Test: "walks on from the
first wall of the practice room as one body...".
