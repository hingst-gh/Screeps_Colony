# Change note 11: remote sources judged by return, with containers and roads

## What you asked for

1. Decide whether to mine a remote source from its return with only a
   container and no road.
2. Decide on a road by the ongoing return: build it if the return rises
   or stays the same (to the nearest tenth), not if it drops. Count the
   faster trips and the smaller hauling crew, and the road's maintenance,
   but not its construction.
3. Use the construction cost in a second gate, against the ongoing
   gain, to decide which road is built first.

## What changed

**The return a source is judged on.** Energy expected home over the
miner's life, divided by the cost of miner and haulers plus the upkeep
of the container under the miner (about 750 energy per lifetime in a
room nobody owns). It still has to reach 1.5. Distances are now the real
walking route found by the game's path finder, not a straight-line guess.

**A container under every remote miner.** The site is placed under the
miner when it reaches its source. The miner builds it and mends it
itself, so its body now has one CARRY part.

**Roads, gate 1.** The return is worked out again with a road: one tick
per tile both ways, the fewer haulers that needs, 150 energy more for
one hauler's WORK and MOVE parts, and the road's upkeep from decay and
traffic (swamp tiles five times as much). Wanted unless the return, to
the nearest tenth, is lower than without.

**Roads, gate 2.** For wanted roads: energy still needed to build,
divided by the net energy gained per tick, gives the payback time. The
quickest payback is built first, one road at a time. Roads with no
energy gain come last, cheapest first. No road is refused for a long
payback. `explain("Outposts W24S27")` shows both returns, what is left
to build and the payback for every source.

**Building and mending.** Home-room tiles are built by builders and
mended by builders and towers. Tiles in the other room are built and
mended by one hauler per road that carries a WORK part.

**One fix from the live room.** Haulers for a source are no longer held
back by a nearly finished extension once that source's miner is digging.
On your room the piles at both remote sources grew past 700 with one
hauler while haulers waited.

## Choices I made that you may want different

- **The container is treated like a road:** only its upkeep is in the
  return, not the 5,000 to build it. You said that about roads; applying
  it to the container is my reading.
- **The miner builds its container slowly:** one load every 50 ticks,
  about a quarter of what a small miner digs, so the colony keeps most
  of the income while it goes up. It takes about 5,000 ticks. Faster
  building would mean less energy home meanwhile.
  (`REMOTE_CONTAINER_BUILD_EVERY`)
- **The miner mends its container under 90% health.**
  (`REMOTE_CONTAINER_REPAIR_BELOW`)
- **Remote roads start in stage 2,** like roads at home.
- **Upkeep counts every tile of the route.** Tiles shared with another
  road are free only in the building cost.
- **At 300 capacity the remote miner has one MOVE** (2 WORK, 1 CARRY,
  1 MOVE), so it walks to its source at a third of the speed on open
  ground. From 350 capacity it has two.

## What the numbers look like

For a source 40 tiles away, drop-off container built, no swamp:

| Spawn capacity | Return without road | With road | Road wanted | Payback |
|---|---|---|---|---|
| 300 | 2.9 (3 haulers) | 3.1 (2 haulers) | yes | about 77,000 ticks |
| 550 | 2.8 (3 haulers) | 3.1 (2 haulers) | yes | about 43,000 ticks |
| 800 | 2.6 (2 haulers) | 3.4 (1 hauler) | yes | about 25,000 ticks |
| 1,300 | 3.0 (1 hauler) | 2.8 (1 hauler) | no | none |

At 1,300 one big hauler already does the trip alone, so the road only
adds cost.

## Where to change it

- `REMOTE_MIN_RETURN`, `RETURN_DECIMALS`, `REMOTE_CONTAINER_BUILD_EVERY`,
  `REMOTE_CONTAINER_REPAIR_BELOW`, `ROAD_SITES_MAX` in
  `src/config/Tuning.ts`.
- The arithmetic and both gates: `src/outposts/RemotePlan.ts`
  (`estimate`, `road`, `roadOrder`).
- Routes: `src/outposts/Routes.ts`.

## Limits and ideas

- **A verdict can change as creeps get bigger.** The number of haulers
  moves in whole creeps, so a road can be wanted at one spawn capacity
  and not at the next. In the simulation one road was nearly finished
  when a bigger hauler body made it "not wanted". Its tiles stay and are
  still used, but its unfinished sites are left and its WORK hauler is
  no longer made, so the part outside the home room wears out. A rule
  such as "a road once started is finished and kept" would stop this;
  it is not in, because you said a drop rules a road out.
- The simulator has no fatigue and no swamp, so the speed gain is
  calculated, not measured. Route finding, building in a room you do not
  own and the container have not been seen on the live server.
- Miners made before this change have no CARRY part. They keep digging
  onto the ground; the container starts with the next miner.
- Roads inside the other room are mended only where the WORK hauler
  walks. If its path leaves the road, those tiles wear out.
- Batched repairs, and counting haulers by carrying capacity, are still
  open questions and are not in this change.
- Tested by 201 tests in all, among them 12 on the arithmetic and gates
  and 2 whole-room simulations of 9,000 ticks.
