# Change note 7: harvesting the rooms next door

## What this adds

You asked for remote mining before controller level 4 for a colony that
starts with one source. A colony now harvests sources in neighbouring
rooms from stage 1, whenever its own room has fewer sources than it
should.

**The rule for when.** A colony aims for the income of 2 full sources in
stage 1 and 3 from stage 2. A remote source nobody has reserved gives
half of what an owned one gives, so it counts as half. Your room, with
one source, looks for 2 remote sources now and 4 from stage 2. A room
with two sources looks for none in stage 1 and 2 from stage 2. This is a
rule about source counts, not about any one room.

**The rule for whether it pays.** A source is only used when each
harvester is expected to bring home at least 1.5 times its own cost in
its 1,500-tick life. With the smallest harvester (300 energy) that allows
an estimated trip of up to 75 tiles; with full-speed bodies from 350
energy, further. `explain("Outposts W24S27")` shows the figure for every source.

**How it works.**

1. *Scout*: one creep of a single MOVE part (50 energy) looks into each
   neighbouring room.
2. *Intel* notes what is there: sources, owner, reservation, Source
   Keepers, other players' creeps.
3. *Outposts* picks the nearest sources that are allowed and pay, and
   orders harvesters for each.
4. A *remote harvester* walks out, digs until full, walks home and uses
   the energy like a pioneer. Then it goes again.

**Your conduct rules outside your room.** The bot does not use a room
another player owns or has reserved, and does not move in where another
player's creeps are already working. If someone arrives after the bot,
both carry on. An attack on one of your harvesters is a hostile act and
goes on that player's record. Rooms it harvests now count as its
territory, though nothing of the bot fights there yet.

**Danger.** An armed Invader, or an armed creep of a Hostile player, sends
the harvesters home at once. The room is left alone for 500 ticks after
the last sighting.

## Why it is built this way

- **Harvesters that carry their own energy**, not miners on containers
  with separate haulers. By my arithmetic the container setup brings
  about a quarter more per source, but needs a container built and
  repaired in a room you do not own, and loses energy on the ground when
  hauling falls behind. The simple kind works from a 300-energy spawn
  and has nothing to maintain. The better kind is worth it once roads
  and reserving are in.
- **Only rooms next door, and map distance with 30 % added**, not real
  paths. It keeps the choice cheap and explainable. A room behind a long
  wall will be judged closer than it is.
- **Spawn order.** Harvesters come after pioneers, miners, haulers and
  builders, and before upgraders. The home room is staffed first.

## How it was checked

170 tests pass. In a simulated room with one source and a quiet neighbour
with two: the scout goes out, both sources are chosen, harvesters bring
energy home, and over 3,000 ticks the colony puts 24,157 energy to use
against 11,001 without the neighbour. Rooms owned, reserved or already
worked by another player are left alone and the reason is shown. An
invader sends harvesters home and they return after the waiting time. An
attack on a harvester makes the attacker hostile.

Not proven: real paths, swamps and traffic between rooms. The simulator
walks in straight lines without collisions, so the gain on the live
server will be smaller than the figure above. I do not know what your
neighbouring rooms hold; the scout will find out.

## Things you may want changed later

In `src/config/Tuning.ts`, Outposts block:

- `INCOME_TARGET_SOURCES` (2 in stage 1, 3 after) and `OUTPOST_SOURCES_MAX` (4).
- `REMOTE_MIN_RETURN` (1.5) and `REMOTE_PER_SOURCE_MAX` (5).
- `REMOTE_AVOID_TICKS` (500), `SCOUT_REFRESH_TICKS` (3,000).
- `SPAWN_PRIORITY_REMOTE` (45).

Calls I made that you may see differently:

- The bot stays out of a room where another player already works, even
  a room with a free source. Your earlier rule was to coexist and use
  free sources; I chose the more cautious reading for moving in, and
  coexisting for when they arrive second.
- Harvesters flee from Hostile players' armed creeps but keep working
  beside a Neutral player's armed creeps, as in your own rooms.

## Still to come in this piece

Roads, miners on containers with haulers for outposts, reserving
outposts, guards for outposts, storage at level 4, and shifting outposts
between colonies.
