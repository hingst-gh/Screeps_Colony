# 0089 Walls raised before the area opens to all players

## Why

The attack test (docs/guide/attack-test-levels-4-6.md) shows that wall
hits are the only thing that buys time against a boosted squad, about 26
ticks for each 100,000 hits, and that a level 4 room at its peace-time
goal is opened by a plain squad of seven in about 50 ticks if it arrives
before defenders are made. The walls only went to the higher goal once a
player had attacked us. The respawn area's walls come down on a set
date, and after that any player can walk in.

## What changed

- `SiegePlan.open(status, endsAt, now)`: is the room open to every
  player, or will it be within `WALL_BRACE_LEAD_DAYS` (21)? It reads
  what `Game.map.getRoomStatus` says of the room. Unknown counts as not
  open.
- `SiegePlan.bracing(before, stored, open)`: in such a room, walls may
  go to the higher goal (3 times the usual) while storage holds
  `WALL_BRACE_STOCK` (40,000), and on down to `WALL_BRACE_FLOOR`
  (25,000).
- `BuildProcess` sets `colony.brace`; the ordinary repair duty in
  `WorkerDuties` and the goal shown by `explain("Walls ROOM")` use it.

## What it costs

Only spare energy, through the one builder a room keeps for repairs.
Building, the spawn and the defence come first as before. A room with no
storage does not brace: early growth is worth more there.

## Not seen live yet

Needs storage with 40,000 energy in a room whose area opens within 21
days.
