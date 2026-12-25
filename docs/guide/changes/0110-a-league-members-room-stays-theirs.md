# 0110: A league member's room stays theirs between sightings

## Why
Live, the colony W29S24 started on a source in W28S25 that Psyche, a
league member, was working: an Invader had pushed Psyche's miner off
its tile, and at that look nobody stood at the source. The rule so far
only knew "a league member's digger stands beside the source now".
W28S25 is not one of the rooms agreed as ours. Our crew dug there for
about 620 ticks until the room was put on the no-go list by hand.

## What changed
- Outside the agreed rooms, a room is not started on while a league
  member's worker, claimer or reservation was seen there within the
  last 3,000 ticks (`LEAGUE_WORK_MEMORY`, two creep lives). A miner
  that stood aside, a reservation that ran out, or an Invader visit no
  longer make the room look free.
- Whoever holds a room's reservation now counts as using it in the
  scouts' notes, like a player with workers there.
- A room we already work beside a league member (the shared room
  W29S25) is not given up by this rule; there the old rule decides:
  their digger at the very source.

## Test
`test/outposts/OutpostPlan.test.ts`, "leaves a room outside the agreed
ones to a league member who worked there lately".
