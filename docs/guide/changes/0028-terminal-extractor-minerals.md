# Change 28: terminal and mineral at level 6; who counts as using a room

## What changed

- **Terminal.** At controller level 6 its site is placed on the tile
  kept for it beside storage. It is only built for now; trading and
  sending between rooms come with the next change.
- **Extractor and mineral.** An extractor site is placed on the mineral.
  A new process, `Minerals ROOM`, digs it with one miner that carries
  its own loads to storage (sets of 2 WORK, 1 CARRY, 2 MOVE).
- **Who counts as using a room.** A room is kept off the claim list only
  when another player's creeps with WORK or CLAIM parts were seen there
  in the last 25,000 ticks. A scout or a creep passing through no longer
  counts.

## Why

- Level 6 is where minerals, trade and (at 7) the factory start. In
  Season 12 the score comes only from factory goods, which need the
  room's mineral and a terminal; on the main world the same parts feed
  labs and trade later.
- One self-hauling miner: a mineral holds 15,000 to 70,000 and returns
  after 50,000 ticks, about one unit per tick. A bigger crew would
  finish sooner and then stand idle.
- The claim rule: change 27 kept a room off the table for a day after
  any creep of another player was seen in it. Drenin's note on that
  (2026-12-23): "the rule is a bit restrictive to put things off the
  table, just due to presence. For instance a scout in a room could
  stop us from claiming it even if the scout came from many tiles away
  and it is more reasonable we take the room instead of them." Agreed
  and changed: only working creeps show that a room is in use.

## Open question on the claim rule

Still judged by presence alone, not by who is nearer. A player digging
there from far away keeps the room off our list, even where our claim
would be the more reasonable one. A fairer rule would weigh how far
each side's nearest owned room is. Not built yet.

## Limits

- The terminal does nothing yet.
- The mineral miner's work is not exercised in the simulator (its store
  holds energy only); the decisions are unit tested.
- The simulator test files were split (Simulation, Outposts, Economy,
  Growth, Level6) so no single file holds the test runner for more than
  a minute, which had started failing the run.
