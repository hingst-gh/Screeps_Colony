# Change 34: share remote sources instead of giving them up

## Why

Drenin, 2026-12-24: on a crowded server, giving up every remote room
another player touches costs too much growth. Harvest alongside the
other empire where possible, gift some of the energy harvested that way
for the collaboration, and decide what to do if a fight starts.

## What changed

- **No longer a reason to stay out:** another player's creeps in a room.
  Only a player who has attacked us (hostile now, or at war) keeps the
  bot from moving in. Rooms they own or have reserved stay off limits:
  the game refuses digging there.
- **Our part only.** Intel notes, per source, the WORK parts another
  player has beside it. The source's energy is split by WORK parts, and
  the return, the miner's size and the hauler count are worked out from
  our part.
- **No reservation of a shared room**, since it would shut the other
  player out.
- **The gift:** 10% of what our miner digs at a shared source, handed by
  a hauler to one of their creeps within 3 tiles of the source that has
  room, once 100 is owed. At most 1,000 is ever owed. `explain("Outposts
  ROOM")` shows the total given.

## Choices that are mine

- 10% and handing it to a creep. Dropping it on the ground would be
  picked up again by our own haulers.
- Splitting by WORK parts is an estimate. Whoever digs faster really
  gets more, so two full-size miners end up near half each.
- If they shoot, the existing rules apply: hostile act recorded, the
  room avoided for 3,000 ticks, gifts stop. Contesting a room by force
  is not built yet.

## Not seen live yet

The gift hand-over has no simulator test (the simulator has no transfer
between creeps). Near the home room today the only shared candidates
are reserved by a player at war with us, so nothing changes there yet.
