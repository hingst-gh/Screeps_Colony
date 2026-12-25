# Change 65: harvesting Source Keeper rooms

Asked for by Drenin on 2026-12-24: keeper rooms were one of the first
goals, and remote sources are to be chosen by return on investment.
Follows change 61, which added the arithmetic.

## What was missing

The bot refused every room with keeper lairs. Its keepers also marked
the room as unsafe for good, and nothing knew how to keep miners out of
a keeper's reach.

## What changed

- **Outposts scores keeper rooms.** A room with lairs is no longer
  refused once the spawn can make a hunter that wins (5,600 energy,
  level 7) and the colony has storage. Each of its sources is scored
  with the keeper room's miner (`lairMiner_T`), then the room is judged
  as a whole with the hunter's cost and the share for Invader raids,
  and all its sources compete with that return. Below level 7 the
  refusal says why.
- **A new process, Keepers**, one per colony. It orders one hunter per
  keeper room, only once a miner for that room has been ordered, and
  directs it: fight a live keeper, otherwise wait at the lair whose
  keeper comes next; mend first when a fight would leave it under its
  margin; back off and mend if it is nearly dead. It guards the lairs
  of the sources we dig at and leaves the mineral's lair alone.
- **Stepping back.** In Outposts, a miner or hauler bound for a guarded
  source keeps 5 tiles from the source, the lair and the keeper while a
  keeper lives and shortly before one appears. A loaded hauler goes
  home instead. `src/keepers/KeeperWatch.ts` reads the lairs once a
  tick per room.
- **Routes.** In a room with lairs the walking code (`Mover`) prices
  the tiles round every lair and its source at 10, and a live keeper's
  reach, or a lair 25 ticks before a keeper appears, at 30. Routes go
  round where they can and still reach the source a creep works at. A
  room without lairs is searched exactly as before.
- **Intel.** Source Keeper creeps no longer set a room's danger or
  count as Invaders seen there. Invader creeps still do.

## Why this way

- The hunter is only ordered after a miner: in the first simulator run
  it stood in the room for 4,000 ticks clearing lairs for nobody,
  because Outposts was holding the miners back for an extension.
- The hunter starts a fight only when it would end it with 1,000 hits
  to spare. With half that margin the simulator's hunter dropped to 900
  hits when two keepers came close together.
- One hunter that wins alone keeps this simple. The plan picked a
  creep that shoots and heals over a hand-to-hand one because it is
  the cheapest that is ready for the next lair in time.

## Tested

- `test/colony/KeeperRoom.test.ts` plays a whole keeper room next door
  with keepers that follow the engine's rules: refused at low level;
  at level 7 worked for 6,000 ticks with no miner or hauler ever inside
  a live keeper's reach, none hurt, the hunter never under 1,000 hits.
- `test/keepers/KeeperWatch.test.ts`: lairs tied to sources, stepping
  away, route costs, the refusal rule.

## Not yet

- Not seen live: the colony is far below level 7.
- The mineral in a keeper room, a pair of small hunters for level 6,
  fighting Invader groups there, and bigger haulers for the long walk.
- The raid share (a fifth) is a guess.

## What to look for

`explain("Outposts ROOM")` and `explain("Keepers ROOM")`, as listed
under "Built ahead, not yet seen live".
