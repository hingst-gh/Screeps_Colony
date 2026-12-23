# Change 22: founding new colonies

## Why

The account may own 4 rooms and owned 1. More rooms is the largest gain
available: each brings its own sources, spawn and controller. The
comparison with public top bots ranked it first, and the walls of the
respawn area around the first room come down on 2027-01-11, after which
free rooms nearby can be taken by others.

## What changed

- A new Expansion process under Empire. While the account may own
  another room, it chooses one, sends a claimer, and has the founding
  colony keep 3 settlers there until the new room has a spawn and 550
  spawn capacity. One colony is raised at a time.
- Room choice is in `src/expansion/ExpansionPlan.ts`: the rules that
  rule a room out, and the score (20 per source, +5 for touching the
  founding colony, -4 per extra room of distance, -6 per source we
  already harvest there).
- A new room's first spawn goes on the most open ground near its sources
  and controller (`Placement.spawnSpot`). Pioneers in a room without a
  spawn build before anything else.
- The spawn can now make a creep for another colony (the settlers), and
  counts it against the wish that asked for it.
- Scouts look two rooms out while a room is wanted.
- Creeps going further than next door walk room by room along a way that
  avoids Source Keeper rooms, other players' rooms and zone walls
  (`src/world/SafeRoute.ts`).
- A room that becomes ours is marked so in the notes, so the founding
  colony stops harvesting and reserving there.

The full description is in "Founding new colonies" in how-it-works.md.

## Choices that are mine

- Founding needs controller level 4 and 1,300 spawn capacity.
- Search range of 2 rooms. Further rooms are harder to help and their
  terminals need a chain of nodes to connect.
- A room touching another player's room is not claimed, in line with the
  conduct rules.
- A room the founding colony harvests can still be chosen. That colony
  loses those sources, but the same sources worked from a spawn beside
  them give more than hauled over 50 tiles.
- The claimer and settlers are made ahead of remote crews (priorities 48
  and 47).

## Limits

- Not seen live yet. Tested in the simulator: claiming next door and two
  rooms out, building the spawn, the new room making its own creeps.
- The new room gets no energy carried in, only settlers who harvest
  there. No defenders are sent with them.
- The founding colony does not yet look further than next door for
  sources to replace those it gives up.
- The rest of the new room's layout is still planned around its spawn,
  one structure kind at a time. A full base plan comes later.
