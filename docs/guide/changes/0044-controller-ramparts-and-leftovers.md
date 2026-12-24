# Change 44: ramparts beside the controller, and what an earlier owner left

Built ahead. Neither part has run live yet; see "Built ahead, not yet
seen live" in `how-it-works.md`.

## Ramparts beside the controller

A CLAIM creep that stands beside a controller and attacks it blocks
safe mode for 1,000 ticks. The siege review of our own room found that
nothing stops a creep from walking up to ours.

From level 3 (`CONTROLLER_RING_FROM_LEVEL`), once a tower stands and
the spawn and tower are covered, Build puts a rampart on every free
tile beside the controller, one site at a time. No enemy can stand on
our ramparts, so none can get beside the controller without breaking
one first. Our own creeps walk over them as before. Tiles of rock, and
tiles that already hold a wall, need none.

Cost: up to 8 ramparts, raised to the level's goal like any other
(30,000 hits at level 3, which is 300 energy each).

In the simulator a room shaped like W29S22 has its tower at tick 7,125
and the ring follows within about 500 ticks, long before the first safe
mode ends at tick 20,000.

## Leftovers of an earlier owner

The owner's rule, after the bot wrongly cleared W29S22's old walls for
one deploy: keep them, plan our own defence as though they were not
there, and remove one only when it interferes.

- Built walls and another player's buildings in a room we own are
  kept. Nothing is spent on raising them: builders and towers mend
  only our own ramparts, roads and containers, and the bot builds no
  walls of its own.
- The rampart line is planned from the terrain alone, so a leftover
  wall is never counted as part of it.
- Every 500 ticks (`LEFTOVER_CHECK_TICKS`), and only while leftovers
  stand, Build walks from the spawn to each source, the controller,
  the mineral and one exit tile on every open side of the room.
  Stepping through a leftover counts as 20 tiles more
  (`LEFTOVER_DETOUR`). A leftover is removed only when the cheapest
  walk still crosses it: it shuts the goal in, or going round is more
  than 20 tiles longer. Exactly the tiles on that walk go, usually one.
- Never removed: walls on the room's edge (they belong to the zone),
  anything of ours, and a building that still holds something. Nothing
  is removed while an enemy is in the room.

The walk is a plain search over the room's 2,500 tiles
(`src/layout/LeftoverPlan.ts`), about a millisecond every 500 ticks,
and nothing at all in a room without leftovers.

Not covered yet: emptying a storage or terminal another player left
behind, and an old extractor standing on the mineral.
