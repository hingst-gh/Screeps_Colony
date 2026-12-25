# Change 59: the buildings of levels 7 and 8, and upgrading at the limit

Built ahead on 2026-12-24, for the late-game economy. Nothing here runs
before controller level 7.

## What was missing

The bot placed the factory and the observer, but not the second and
third spawn, the power spawn or the nuker. At level 8 it would have
kept making upgraders for all unused energy, although the game takes
only 15 energy a tick from a level 8 room: every further WORK part
would have been paid for and done nothing.

## What changed

- **Spawns.** A second at level 7, a third at level 8, one site at a
  time, on the free tile of the base's checkerboard nearest storage
  (at least two tiles from it, so the tiles touching storage stay for
  link, terminal and factory). With three spawns the colony makes three
  creeps at once, which the big late bodies need: a 50-part creep takes
  150 ticks of one spawn.
- **Power spawn.** Level 8, near storage, started only while storage
  holds 100,000 energy (it costs 100,000). The keeper keeps it loaded:
  power when it holds under 20, energy when under 2,500, and only
  while storage holds 100,000. The Power process (another piece of
  work) calls the processing.
- **Nuker.** After the power spawn, under the same rule. The keeper
  fills it with ghodium the room holds above 1,000 (kept for the labs)
  and with energy storage holds above 150,000. A loaded nuker is a
  reason not to attack us. The economy code never fires it; only
  `nuke("ROOM", "launch")` from the console does.
- **Ramparts** over terminal, factory, power spawn and nuker, after the
  spawns, towers and storage have theirs.
- **Building order.** Labs, power spawn and nuker now come before
  roads in the builders' order; they had no place in it.
- **Upgrading at level 8.** One standard upgrader with 15 WORK, no
  excess upgraders. Upgrading at level 8 still counts toward the
  account level, which is what allows more rooms.
- **Stages 4 and 5** no longer say "not built yet".

## Why these numbers

- 100,000 in storage before a 100,000 building: a power spawn or nuker
  is never urgent, and a storage emptied for one leaves nothing for
  defence.
- 150,000 before nuker energy: the nuker swallows 300,000. It gets only
  what is truly spare.
- Power spawn thresholds: it holds 100 power and 5,000 energy; one
  keeper load refills either.

## Not done here

- Links at the sources (the planning work has them).
- Ghodium is not made on purpose for the nuker; it gets what the labs
  leave over. Buying it comes with the market work.
