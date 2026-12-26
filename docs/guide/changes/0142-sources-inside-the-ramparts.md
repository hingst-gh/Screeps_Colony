# 0142: Sources inside the ramparts

## Why

The owner asked to evaluate the minimum cut for the ramparts so that it
takes in at least one source, both where possible, without the number
of rampart tiles blowing up. A room under a long siege can then go on
harvesting and feed its spawns, towers and wall repair by itself.

## What was found

The rampart line was already a minimum cut (`src/defense/WallPlan.ts`),
drawn round the base only. Sources were inside by luck or not at all.
Three ways to bring them in were measured on the four rooms we own, as
new ramparts for both sources:

| Room | Line today | One longer line round base and sources | More line added, base line kept | Ramparts over the miner and its way |
|---|---|---|---|---|
| W29S22 | 23 | 31 in all, at least 26 of them new | 29 new | 16 new |
| W29S24 | 19 | both sources are inside already | 0 | 0 |
| W26S23 | 32 | 35 in all, at least 23 of them new | 24 new | 15 new |
| W26S21 | 31 | first source inside; the second cannot be shut in | same | first inside; second not possible |

- **One longer line** has the fewest tiles in the end, but it shares
  almost nothing with the line already standing, so nearly all of it
  would be built new and the old one given up. Worse, the base would
  then sit behind stretches 20 tiles and more from the towers, where a
  tower does a quarter of its damage. Whoever breaks the wall by a far
  source would be inside the base.
- **More line added** to the base's line keeps every enemy 3 tiles from
  the miner, but costs the most.
- **Ramparts over the miner and the open part of its way home** cost
  the least in our rooms. A creep on a rampart cannot be hurt until the
  rampart is gone, and no other player can step onto it.

Being inside the line was not enough to count: ranged attacks carry 3
tiles over rock and over ramparts. In W29S22 the first source is behind
the line today and still has 7 tiles of its way within range of ground
an enemy can reach.

## What changed

- **The base's line stays exactly as it is.** Ramparts for the sources
  are added to it and kept apart from it (`wall.o` in the colony's
  memory). So nothing is taken down, an enemy who breaks them has taken
  a source and not the base, and defenders, safe mode and the league's
  gates go on working on the base's line as before.
- **For each source the cheaper of two ways** (`src/defense/SourceLine.ts`):
  more line round it (a minimum cut that counts the base's line as
  standing), or ramparts over the miner's tile and every tile of its way
  home that an enemy could fire on. A source already out of reach and
  out of range costs nothing and is counted as inside.
- **The limit:** one source may add 15 ramparts, all sources together
  25 (`SOURCE_LINE_EXTRA_EACH`, `SOURCE_LINE_EXTRA_ALL`). A rampart costs
  0.03 energy a tick to keep and a source brings 10, so 15 ramparts take
  under a twentieth of what the source gives. Raising them is the real
  price: 1,000 energy each at level 4, 100,000 each at level 8. With 25
  in all the wall never doubles. The cheapest source is taken first and
  each must fit the limit by itself; one that does not is left outside
  and the explanation says what it would have cost.
- **When they are built:** from level 4 with storage standing, and only
  once the base's line stands whole with its weakest rampart at half the
  level's goal, storage holds 10,000 energy and no war or enemy force
  is on. They share the limit of 4 rampart sites at a time.
- **League:** with a league, nothing is added that shuts a way through
  the room which the base's line leaves open.
- `explain("Walls ROOM")` lists each source: inside or left outside, how,
  at what cost, what the other way would have cost, and what the added
  ramparts are waiting for.

## What it means for our rooms

W29S22: 7 and 9 ramparts, both sources. W29S24: nothing to add, both are
inside. W26S23 (from level 4): 5 and 10, both sources. W26S21: the first
source is inside; the second stands at 46,30 and its road runs along the
room's edge, where the game allows no rampart, so it stays outside.

## Limits

- The way home is taken as the road runs. Creeps keep to roads because
  they are cheaper to walk, but nothing yet forces a hauler to stay on
  the covered tiles when another creep is in its way.
- A source by the room's edge is left out even where a rampart over the
  miner alone would do once it has a link.
- Ramparts planned earlier and no longer wanted are not removed.
