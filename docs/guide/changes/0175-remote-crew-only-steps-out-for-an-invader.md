# 0175: A remote crew only steps out of the room for an Invader

## Why

Live check at tick 75805135: five Invader raids of one creep each in three hours. Guards killed each within 93 to 131 ticks. But the sources stayed undug far longer: 623 ticks at 18,35 in W29S25, 309 in W28S22, 276 in W28S23, 203 in W25S21. Upgrading fell from 80.0 to 72.1 points a tick.

The cause is in how the crew ran. When armed enemies were seen, the miner and haulers were given the task "walk to the home room's hub", and that task ran to its end even after the room was clear again. For 18,35 in W29S25 that is 91 tiles each way, at a third of a tile a tick for a miner off the road.

## What changed

`OutpostsProcess`, for remote miners and haulers:

- Invader creeps never leave their room and are usually dead within a creep's walk home. So when the danger is from Invaders only (`dnpc` in the room's notes), the crew stops in the first safe room on its way, `REMOTE_WAIT_FROM_EDGE` (4) tiles from the edge, and waits there.
- From a player's armed creeps it still goes all the way home: those follow.
- A hauler with a load always carries it home.
- The moment the room is no longer marked unsafe, a creep still walking home from it turns round (`creep.memory.fled`).
- A closed room's sources are taken off the colony's list, so the crew has no source while it waits; the room it was sent to (`creep.memory.out`) decides.

## What to watch

- The crew waits near a border tile. A second Invader group entering the room it waits in sends it on home in the usual way.
- Time a source is undug after an Invader dies. Expected now: the walk from the next room, tens of ticks, plus a new miner where one was killed.

## Tests

`test/colony/Outposts.test.ts`: "only steps out for an Invader: the miner waits just inside the next room, not at the spawn, and is back at its source soon after".
