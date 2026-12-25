# 0063 Links at far sources

## Why

Until now the bot built two links at most: beside storage and by the
controller. The game allows 3 at level 6, 4 at level 7 and 6 at level 8,
and those slots stood empty. A link loses 3% of what it sends. A hauler
on roads costs about 0.2% per step in body cost, and CPU for every move.
With a CPU limit shared by the whole empire, fewer creeps walking matters
as much as the energy. The comparison thread found that Overmind, The
International and hivemind all link their sources.

## What changed

- **Plan** (`BuildProcess`, `Placement.sourceLinkSpot`). For each source
  whose container (or its building site) is 15 or more steps from
  storage, a link tile is chosen touching the miner's tile, the one
  nearest storage. Kept in `Memory.colonies[room].slinks`.
- **Order.** The link beside storage first. Then as many as the level
  allows, by steps from storage times energy per tick
  (`LINK_SOURCE_FLOW` 10, `LINK_CONTROLLER_FLOW` 15).
- **Miner** (`Bodies.linkMiner`, `MiningProcess`). Beside a standing
  link the next miner has the same WORK parts plus two CARRY, and hands
  what it digs to the link in the same tick it digs. A miner already
  there without CARRY works on until it dies of age; what it digs goes
  into the container as before.
- **Sending** (`LinkProcess`). A source's link sends 400 or more to the
  controller's link while that has room, otherwise to the link beside
  storage.
- **Hauling** (`HaulingProcess`). The link beside storage is loaded only
  with what the controller's link has room for. What it holds beyond
  that (200 or more, `LINK_UNLOAD_MIN`) is a supply that haulers carry
  into storage.

## Checked

New simulator test in `test/colony/Growth.test.ts`: at level 6 a source
far from storage gets the third link, the near one none; a miner with
CARRY takes over and more than 2,000 energy goes through the link in
2,500 ticks.

## Also in this change

- A test founding a colony in a room that still holds an earlier
  owner's spawn (the game allows one spawn and counts theirs), an
  extension and a full storage: their spawn is removed, ours is built,
  and the energy in their storage is used.
- The simulator now knows the spawn limit, and counts only our own
  spawns and extensions as spawn energy, as the game does.

## Not yet seen live

W29S22 is level 2; links come at level 5.
