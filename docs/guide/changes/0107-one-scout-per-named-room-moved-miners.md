# 0107: One scout per named room; a moved remote creep drops its old task

## Why
- After change 0106 two colonies each sent a scout to the same named
  room, and Expansion still said a named room was "not within 4 rooms"
  although the limit for named rooms is 8.
- Live, a remote source with a full crew of haulers had no miner for
  about 960 ticks, right after the room next to it became a colony of
  ours and its remote crew was moved to other sources. Up to 9,600
  energy stayed in the ground while haulers and reservers were paid.

## What changed
- A named room is looked at from the colony nearest to it only.
- Expansion says of a named room out of reach that no way of at most 8
  rooms leads there without crossing another player's room.
- A remote miner or hauler moved to another source because its own was
  given up drops the task it had at the old source at once.

## Honest limit
The dropped task is a likely cause of the 960 ticks, not a proven one:
a miner that kept digging at the old source would have counted as the
new source's miner. The simulator does not reproduce the gap (there a
digging task ends by itself often enough). The live check should watch
that every remote source with haulers has a miner on it or on its way.

## Tests
`test/colony/Outposts.test.ts`, "a remote miner whose source was given
up"; `test/expansion/NamedReach.test.ts`.
