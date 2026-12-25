# Change 73: a siege squad that pulls back heals next door and goes in again

Built ahead from the simulator. Not seen live: no siege has been run,
and none starts until the owner names a room with `besiege`.

## What was wrong

A squad withdraws when its healing falls behind the damage it takes.
Until now that ended the siege: the whole squad walked home, was
recycled, and the room was scouted again 1,500 ticks later. A squad
that had lost nobody, and only lacked two ranged fighters against a
defender the scout had not seen, was thrown away with most of its life
left.

## What happens now

At the moment the squad withdraws, the room is judged again with what
the fight showed (the defenders are in the facts now):

1. The usual sizing is played in the battle model. If it fails, one
   more ranged fighter is added and it is played again, up to four more.
2. If a squad that would win needs at most four creeps more than are
   alive, and the creeps alive have at least 400 ticks left beyond the
   walk, the squad goes to the staging room next door instead of home.
3. There it heals itself and shoots only the target owner's creeps that
   follow it. The missing creeps are made under the same rules as any
   siege creep: lowest spawn priority, only from spare energy, within
   the siege's budget.
4. It goes in again when every creep is at full health and the squad is
   complete, or after 300 ticks of waiting with what it has.

This happens once per siege. A second withdrawal sends the squad home
as before, and so does any case where the numbers say no.

## A limit on holding ground

Change 71 let the squad stay at the wall while its ranged fighters
shoot down defenders who came out. That rests on an estimate of how
long the kill takes. A defender healed from behind its wall by
something the scout could not count would have kept the squad there
for good. The squad now holds for twice the estimated time, and 12
ticks at least, then withdraws.

## How it was checked

One new test in the simulated world: a siege of a room with one tower;
when the wreckers reach the wall a creep of 25 ATTACK steps out and is
healed 190 a tick from behind. The squad of 3 wreckers, 5 healers and
1 ranged fighter pulls back without loss, waits next door, is joined
by three more ranged fighters and a healer, goes in again, kills the
defender and takes the room. It also checks that the squad does not
stand on the border (the simulator's new bounce count).

All 717 tests pass, and the build succeeds.

## Settings (Tuning.ts, starting values, not tested live)

| Setting | Value | Meaning |
|---|---|---|
| `SIEGE_REGROUPS` | 1 | Times a squad may pull back and return in one siege |
| `SIEGE_REGROUP_EXTRA` | 4 | Most creeps it may ask for to return |
| `SIEGE_REGROUP_WAIT` | 300 | Ticks it waits next door for them |
| `SIEGE_REGROUP_MIN_LIFE` | 400 | Ticks of life a creep needs beyond the walk |
