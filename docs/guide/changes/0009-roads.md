# Change note 9: roads in the colony's own room

## What this adds

From stage 2 a colony lays roads in its own room. On a road a creep
moves at full speed with half as many MOVE parts, and swamp no longer
slows it.

**When.** Only once every container, extension and tower the controller
level allows is standing. Spawn capacity and containers are worth more
than faster walking, so they go first. When a new level allows more
extensions, road laying pauses until they are built.

**Where.** From the drop-off point (the container beside the planned
storage spot) to the spawn, to each source, to the controller, and to the
room edge toward each remote source. Before a drop-off point is planned,
the spawn is the centre.

**How fast.** At most 3 road sites at a time, growing outward from the
centre, so the first tiles are useful while the rest are still to come.

**Upkeep.** Roads wear out under traffic and over time. Builders and
towers already mended roads under half health; a builder is now kept
for that when nothing else needs building.

## Where to change it

- `ROAD_SITES_MAX` in `src/config/Tuning.ts`: road sites open at once.
- `src/layout/RoadPlan.ts`: which tiles come next.
- `planRoads` in `src/processes/colony/BuildProcess.ts`: which routes get
  a road and in what order.

## Limits and ideas

- Your room is in stage 1, so no road will appear until it reaches
  stage 2 (controller level 2 and 550 spawn capacity) and its
  containers and extensions are built.
- Roads stop at the room edge. Roads inside outpost rooms come later,
  with the container under each remote miner.
- Creep bodies are not yet changed to use fewer MOVE parts on roads,
  and the remote mining estimate does not yet count the faster trip.
- The paths are worked out again every 25 ticks. That costs little CPU
  now; with many rooms they should be remembered.
- Tested by 3 rule tests and one whole-room simulation, which laid 41
  road tiles in 9,000 ticks without ever having more than 3 sites open.
  The simulator has no fatigue, so the speed gain itself is not
  measured. Not yet seen on the live server.
