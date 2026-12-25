# 0070: Guards against a hostile player's raiders

## What changed

Until now the Guard process only fought the game's own Invaders. When a
player who had attacked us sent a fighter into a room where we dig, the
harvesters left and nothing was done about it until the fighter went
away by itself.

Now, in a room where we dig (or dug until 5,000 ticks ago, since raiders
make us give up the source at once), the fighting creeps of a player
Conduct calls Hostile are answered with up to two ranged guards.

- The guards carry only RANGED_ATTACK and MOVE. They shoot from three
  tiles and step back from any enemy with ATTACK parts that comes within
  two tiles. Raiders keep their distance too, so a close fighter would
  never reach them.
- How many go is worked out as for Invaders (their damage against the
  group's healing and health). A group two guards could not beat is
  waited out, and `explain("Guard ROOM")` says so.
- They are ordered only while the raiders were seen within 1,500 ticks
  and no enemy stands inside the home room. The home room's own
  defenders rank ahead of them at the spawn.
- Nobody else is fired on: not a Neutral player's fighters, not an
  ally's, not a league partner's.

## Why

On a crowded server giving up a remote room to one small raider costs
more than the guard does. This follows the rule that we are passive
until a player has been hostile first.

## Settings (src/config/Tuning.ts)

- `GUARD_RAID_MEMORY` 1500: how long after the last sighting guards are still ordered.
- `GUARD_DUG_MEMORY` 5000: how long a room counts as one where we dig after we were driven out.
- `GUARD_KITE_RANGE` 3: a ranged guard steps back from a close fighter nearer than this.

## Not seen live yet

Checked in the simulator only (test in `test/colony/Growth.test.ts`).
In that run the home room made its own defender first, so the guard
came about 700 ticks after the raider.
