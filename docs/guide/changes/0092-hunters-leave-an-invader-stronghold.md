# Change 92: hunters leave a room with an Invader stronghold

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## Why

Strongholds appear in keeper rooms. Outposts already takes a room with
one off the list, so miners and haulers go home. The hunter did not: it
waited up to 100 ticks inside for the room to come back, as it does
after a raid, and it judged the stronghold's defenders like a raiding
group. Since change 90 the colony could even send three hunters in
against them. None of that counts the stronghold's towers, which hit a
hunter anywhere in the room.

## What changed

- A hunter whose room holds a stronghold (an Invader core above level
  0) walks home at once. It does not wait inside and does not take on
  the defenders.
- No hunters are ordered or sent together against Invaders in such a
  room. `explain("Keepers ROOM")` says: "An Invader stronghold of level
  N stands in ROOM: its towers are more than hunters take on, so the
  room is left until the stronghold is gone."
- The decision is recorded once: "An Invader stronghold stands in
  ROOM: the hunters leave it until the stronghold is gone".

The weak core of level 0, which only reserves a controller, is not
meant: keeper rooms have no controller.

## Not built

Attacking a stronghold for its loot. That needs boosted fighters and a
plan for its towers and ramparts, and is work for the siege code.

## Checked with

- `test/colony/KeeperRoom.test.ts`: at the end a stronghold of level 2
  appears in the worked keeper room. Within 150 ticks no creep of ours
  is inside, the hunters are alive, and none goes back in.
