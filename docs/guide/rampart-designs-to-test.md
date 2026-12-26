# Rampart designs to test in the simulator

The owner's rule (December 26): no change to ramparts until the Sim Lab
runs and the designs below have been tested there against level 8
players and every type of attack. Until then `SOURCE_LINE_HOLD` in
`src/config/Tuning.ts` is true and every room keeps the line it has.
This page says what is to be compared, and where the files for it come
from.

## The designs

Each test case is one line and one inner layer.

Lines:

| Name | What it is |
| --- | --- |
| `today` | The shortest line round the base alone, as the bot draws it today. A source is inside only where the ground puts it there. |
| `today-miners` | Today's line, and a rampart over each miner and the link beside it. This is the design for a room whose sources send by link: no road has to be held. |
| `tight` | One line round base, miners and their roads, as short as can be, and a rampart over each miner that fire can reach over the line. The owner's choice on December 26 ("number 2"). |
| `wide` | One line that keeps every enemy 3 tiles (the range of fire) from miners and their roads. |

Inner layers:

| Name | What it is |
| --- | --- |
| `bare` | No rampart over any building. |
| `bot` | Ramparts over spawns, towers, storage, terminal, factory, power spawn and nuker. The bot builds these today. |
| `key` | As `bot`, and over links and labs too. |

Every rampart has the bot's goal for the level (100,000 hits at level 4
up to 10,000,000 at level 8), so designs differ in where the ramparts
are, not in how strong.

## Ramparts in each design

From the export described below: the bot's own base and planner on our
four rooms' ground. Counts differ by a tile or two from the live rooms,
where the base stands as it happened to grow.

| Room | Level | today | today-miners | tight | wide | inner: bot | inner: key |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W29S22 | 4 | 23 | 25 | 25 | 28 | 3 | 3 |
| W29S22 | 5 | 23 | 26 | 25 | 28 | 4 | 6 |
| W29S22 | 6 | 23 | 26 | 25 | 28 | 5 | 10 |
| W29S22 | 7 | 23 | 26 | 25 | 28 | 8 | 16 |
| W29S22 | 8 | 24 | 27 | 26 | 28 | 14 | 26 |
| W29S24 | 4 | 19 | 21 | 19 | 19 | 3 | 3 |
| W29S24 | 5 | 19 | 22 | 19 | 19 | 4 | 6 |
| W29S24 | 6 | 19 | 22 | 19 | 19 | 5 | 10 |
| W29S24 | 7 | 19 | 22 | 19 | 19 | 8 | 16 |
| W29S24 | 8 | 19 | 22 | 19 | 19 | 14 | 26 |
| W26S23 | 4 | 32 | 34 | 37 | 36 | 3 | 3 |
| W26S23 | 5 | 32 | 34 | 37 | 36 | 4 | 6 |
| W26S23 | 6 | 32 | 34 | 37 | 36 | 4 | 9 |
| W26S23 | 7 | 33 | 35 | 37 | 36 | 7 | 15 |
| W26S23 | 8 | 34 | 36 | 37 | 36 | 13 | 25 |
| W26S21 | 4 | 31 | 33 | 31 | 31 | 3 | 3 |
| W26S21 | 5 | 31 | 33 | 31 | 31 | 4 | 6 |
| W26S21 | 6 | 31 | 34 | 31 | 31 | 5 | 11 |
| W26S21 | 7 | 31 | 35 | 31 | 31 | 8 | 18 |
| W26S21 | 8 | 31 | 35 | 31 | 31 | 14 | 28 |

What the counts already say, before any fight is run:

- Links do not shorten the line. With links the sources stay outside and
  each costs a rampart over the miner and one over its link; without
  links the line takes them in. The two come out within three tiles of
  each other in every room. What links change is which tiles there are,
  and that no hauler walks outside.
- W26S21 is the one room where links decide something: its second
  source lies beside the room's edge and no line can take it in
  (`tight` and `wide` leave one miner outside there). Only
  `today-miners` holds it.
- In W29S24 both sources are inside today's line; the line designs do
  not differ there.
- In W26S23 `wide` comes out one tile shorter than `tight`. The planner
  takes the sources one at a time and does not try every combination,
  so its `tight` there is not the true shortest.
- Ramparts over buildings alone, with no line, are not among the
  designs: a level 8 base has about 90 buildings and every creep in it
  would stand in the open. The inner layers are tested on top of a line.

## What to measure

For each room, level 4 to 8, design and attack plan:

1. Does the room hold: ticks until the first spawn, the storage or the
   last tower falls, or the run ends.
2. Energy the defense spent on repair and tower fire, against energy
   the attack cost.
3. Energy harvested while under attack. This is what the designs with
   sources inside are for.
4. Creeps lost outside the line (miners, haulers), and where.
5. The weakest tile: tower damage there (600 a tower within 5 tiles,
   150 a tower from 20 tiles on) and whether the breach came there.
6. Upkeep in peace: 0.03 energy a tick for each rampart, and the energy
   to raise each to the level's goal (a hundredth of its hits).

Attacks to cover, as the Sim Lab's plan lists them: a drain on the
towers, dismantlers on one tile, a ranged quad that shoots over the
line, a healed melee squad, attacks from two sides at once, controller
attackers, and a nuke followed by a squad. Against other people's bots
as well as our own attack code.

Open questions the test should settle:

- Whether the far stretch of a longer line (W29S22: 180 tower damage a
  tower on `tight`, 150 on `wide`, against 360 today) is where it
  breaks.
- Whether miners under a single rampart outside the line
  (`today-miners`) survive long enough to matter, and whether their
  links do.
- Whether ramparts over links and labs (`key`) pay for themselves. At
  level 8 the goal of 10,000,000 hits equals what a nuke does on its
  centre tile, so every covered building stands through one nuke. Below
  level 8 the goal is lower, and the bot raises the tiles under a nuke
  only once it sees one coming (50,000 ticks' warning).
- With the sources inside, how long a room lasts on its own energy.

## Where the files come from

`test/export/SiegeExport.test.ts` writes them. It is a test helper,
not part of the bot: it runs the bot on a room's real ground in the
test simulator, from one spawn where ours stands, level by level with
every site finished at once, and asks the bot's own wall planner for
each line.

```
SIEGE_EXPORT_LIVE=<dir> SIEGE_EXPORT_OUT=<dir> \
SIEGE_EXPORT_ROOMS=W29S22,W29S24 npx vitest run test/export/SiegeExport.test.ts
```

`SIEGE_EXPORT_LIVE` holds for each room `ROOM-room-terrain.json` and
`ROOM-room-objects.json` as the game's API gives them (any room, not
only ours). Without the two variables the test is skipped.

`SIEGE_EXPORT_NAMES=W1N1=map-a,W2N2=map-b` writes rooms under other
names, for files that leave the project; the real names then stand only
in `private-names.json`, which is not handed on.

It writes `ROOM-terrain.json` (`{ room, terrain }`, 2,500 characters row
by row: 0 open, 1 rock, 2 swamp), and for each room and level 4 to 8:

- `ROOM-rclN-base.json`: the base stamp, `{ room, rcl, structures:
  [{ type, x, y }], meta }`. No ramparts in it.
- `ROOM-rclN-ramparts-LINE-INNER.json`: twelve overlays,
  `{ room, rcl, name, structures: [{ type: "rampart", x, y, hits }], meta }`.
- `index.json`: every pair of base and overlay with its counts.

What the export does not have: an extractor (the test simulator's bot
does not place one), stores (the scenario fills storage and towers),
and a link at every source: the bot builds few links in a room
whose sources are near, so `today-miners` covers a link only where one
stands beside the miner.
