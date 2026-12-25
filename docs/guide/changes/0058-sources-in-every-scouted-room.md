# Change 58: remote sources scored in every scouted room

Asked for by Drenin on 2026-12-24: a source in a corner room can be
closer than one next door, and "all sources in all rooms should be
scored as even a room 2 away could have a better return". Remote
harvesting stays decided by return on investment.

## What was wrong

The return was already worked out per source, but only for rooms that
share an exit with the colony's room. A corner room, or a rich room two
away, was never a candidate. And a source in use was never given up for
a better one.

## What changed

- **Candidates.** Every room on record. For each source the bot first
  takes the distance as the crow flies: if even that would not reach
  the 1.5 return, nothing more is spent on it. Otherwise the real
  walking route is found (at most 2 new searches a tick, each
  remembered 500 ticks) and the source is scored as before: miner,
  haulers, container upkeep, the miner's life less its walk, swamp.
  No fixed number of rooms: the return sets the limit.
- **The way there.** For a source beyond next door the route must exist
  and must not cross a room our crews keep out of. The rooms it crosses
  are stored with the source. Its miner and haulers walk through
  exactly those rooms, and all come home when armed enemies are seen at
  the source or in a room on the way.
- **Scouting.** While remote sources are wanted, the corner rooms and
  every room further off where a source could pay are looked at every
  3,000 ticks, like the rooms next door. A room is still only used when
  it was seen in the last 6,000 ticks.
- **Switching.** A source in use gives way when one not in use forecasts
  1.3 times its return. The crew moves over. A source whose road has
  been started stays.
- **Guards** also go to a room further off where we dig.
- **Rooms we may not use.** The league rules are unchanged: no-go rooms,
  rooms a league member works outside our agreed list, owned and
  reserved rooms are all refused as before. A refused room that would
  pay is written to `Memory.wanted` with its distance, so Drenin can
  ask for it (`rooms()` in the console lists them).

## What to know

- The forecast does not count the part of a hauler's life spent on its
  last unfinished trip, which grows with distance. The 1.5 margin
  covers it for now; the planning thread will replay W29S22's terrain
  with far rooms to check.
- `explain("Outposts ROOM")` keeps at most 24 lines of reasons.
- A reserver for a far room is still decided by ReservePlan, which
  refuses when the walk leaves too little of its 600 ticks.

## Tests

`test/colony/FarSources.test.ts`: a colony with a poor source next door
and a good one in the corner room scouts the corner room, scores it
"through" the room between, and its miner digs there.
`test/outposts/OutpostPlan.test.ts`: switching at 1.3 times, not below,
and never away from a source with a road begun.
