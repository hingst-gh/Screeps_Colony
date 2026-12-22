# Change note 7: mining the rooms next door, and a drop-off point

## What this adds

You asked for remote mining before controller level 4 for a colony that
starts with one source. A colony now mines sources in neighbouring rooms
from stage 1, whenever its own room has fewer sources than it should.

**When.** A colony aims for the income of 2 full sources in stage 1 and 3
from stage 2. A remote source nobody has reserved gives half of what an
owned one gives, so it counts as half. Your room, with one source, looks
for 2 remote sources now and 4 from stage 2. A room with two sources
looks for none in stage 1 and 2 from stage 2.

**Whether it pays (your rule).** A source is used only when the energy
expected home over its miner's life is at least 1.5 times the cost of the
miner plus the haulers that bring it back. Energy that decays lying on
the ground is taken off the income first: 1 a tick at the source, and 1
more while the drop-off point has no container. With a 300-energy spawn
and a source about 40 tiles away, that is a miner and 2 haulers for 900
energy bringing home about 2,900, a return of 3.2.
`explain("Outposts W24S27")` shows these figures for every source.

**Who does the work.**

1. *Scout*: one creep of a single MOVE part (50 energy) looks into each
   neighbouring room.
2. *Intel* notes what is there: sources, owner, reservation, Source
   Keepers, other players' creeps.
3. *Outposts* picks the nearest sources that are allowed and pay.
4. One *remote miner* per source walks there and digs for the rest of its
   life. What it digs falls beside it.
5. *Remote haulers* collect it and carry it to the colony's drop-off
   point.

**The drop-off point.** The build process now plans where storage will
stand, as soon as there is a spawn, and a container on a tile touching
that spot. The container is built in stage 2 along with the source
containers, and takes deliveries until storage can be built at controller
level 4. Storage then takes over as the destination and nothing else in
the arrangement changes. `explain("Build W24S27")` shows both tiles.

- Home haulers empty the source containers into the drop-off container
  when nobody else needs the energy, and take from it for the spawn,
  towers and upgraders. Builders and pioneers fetch from it too.
- **Before the container exists** (stage 1, and early stage 2), energy
  left on the ground decays. So remote haulers first top up the spawn and
  extensions directly, and put only the rest down on the container's
  tile, in one pile, where pioneers collect it. This is my proposal for
  the gap; the alternative is to build the container earlier, which costs
  5,000 energy a stage-1 room does not have to spare.

**Your conduct rules outside your room.** The bot does not use a room
another player owns or has reserved, and does not move in where another
player's creeps are already working. If someone arrives after the bot,
both carry on. An attack on one of your creeps there is a hostile act and
goes on that player's record. Rooms it mines now count as its territory,
though nothing of the bot fights there yet.

**Danger.** An armed Invader, or an armed creep of a Hostile player, sends
the miner and haulers home at once. The room is left alone for 500 ticks
after the last sighting.

**Also in this change: pioneers top up.** A partly full pioneer between
two jobs picks up loose energy lying within 2 tiles of it, if at least 25
is unclaimed. It never breaks off a job for this and never walks further
for it.

## Why it is built this way

- **One arrangement for every level.** Miner, haulers, drop-off point.
  Later additions slot in without changing it: storage replaces the
  container as the destination; a container under the remote miner stops
  the decay; reserving the room doubles the source and the miner grows;
  roads speed the haulers; guards keep the room open.
- **Only rooms next door, and map distance with 30 % added**, not real
  paths. It keeps the choice cheap and explainable. A room behind a long
  wall will be judged closer than it is.
- **Spawn order.** Remote miners and haulers come after pioneers, home
  miners, home haulers and builders, and before upgraders. The home room
  is staffed first.

## How it was checked

174 tests pass. In a simulated room with one source and a quiet neighbour
with two: the scout goes out, both sources are chosen, each gets a miner
and haulers, energy arrives at home, and over 3,000 ticks the colony puts
22,589 energy to use against 11,001 without the neighbour. Rooms owned,
reserved or already worked by another player are left alone and the
reason is shown. An invader sends everyone home and they return after the
waiting time. An attack on a remote miner makes the attacker hostile.

Not proven: real paths, swamps and traffic between rooms. The simulator
walks in straight lines without collisions, so the gain on the live
server will be smaller than the figure above. I do not know what your
neighbouring rooms hold; the scout will find out.

## Things you may want changed later

In `src/config/Tuning.ts`, Outposts block:

- `INCOME_TARGET_SOURCES` (2 in stage 1, 3 after) and `OUTPOST_SOURCES_MAX` (4).
- `REMOTE_MIN_RETURN` (1.5) and `REMOTE_HAULERS_PER_SOURCE_MAX` (5).
- `REMOTE_AVOID_TICKS` (500), `SCOUT_REFRESH_TICKS` (3,000).
- `TOP_UP_RANGE` (2) and `TOP_UP_MIN` (25) for pioneers.

Calls I made that you may see differently:

- I read your message as: the drop-off container stands beside the
  planned storage tile, and the source containers are the ones near the
  sources. If you meant a deposit container near the home source instead,
  say so.
- The bot stays out of a room where another player already works, even
  a room with a free source, and coexists when they arrive second.
- Remote creeps flee from Hostile players' armed creeps but keep working
  beside a Neutral player's armed creeps, as in your own rooms.

## Still to come in this piece

Roads, a container under each remote miner, reserving outposts, guards
for outposts, the storage itself at level 4, and shifting outposts
between colonies.
