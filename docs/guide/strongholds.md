# Invader strongholds: the rules and what the bot does

Not yet seen live. Written 2026-12-26.

## What a stronghold is

An Invader core of level 1 to 5 with towers, ramparts and, from level
2, creeps of its own. These rules were read from the game's own source
(screeps/common `lib/strongholds.js` and `lib/constants.js`,
screeps/engine `src/processor/intents/invader-core/`, screeps/backend-local
`lib/strongholds.js`), not taken from memory.

- **Where.** Every sector has one at nearly all times, always in one of
  the eight Source Keeper rooms around the sector's middle room. A
  sector with no core (and no core's ruin) gets a new one within minutes.
- **Deploying.** For the first 5,000 ticks only the core stands. It
  cannot be hurt and nothing shoots.
- **Life.** Then the towers, ramparts, containers and roads appear and
  it lives 75,000 ticks, give or take a tenth. Every part carries the
  same collapse timer and vanishes when it runs out, loot included.
- **Raids.** Invader raids come to a sector's rooms only while a core
  above level 0 stands in that sector.
- **Lesser cores.** A deployed stronghold outside a novice or respawn
  area plants level 0 cores in rooms nearby, every 4,000 ticks at level
  1 down to 2,000 at level 5. Those only reserve a controller. A guard
  destroys them (that was built before this change).
- **The core gives the orders.** Towers and defenders act only on the
  core's word each tick. Once the core is destroyed the towers stop
  firing and the creeps stand still until the timer removes them.
- **Targets.** Levels 1 to 3 fire all towers at whatever creep is
  nearest the core. Levels 4 and 5 ignore unarmed creeps, pick a target
  they can kill, and heal their own creeps with the towers.
- **Loot.** The core's loot is in its ruin, which stays until the
  collapse tick. Each container keeps its own under a rampart that has
  to be broken first. A nuke leaves no ruin, so a nuked stronghold
  leaves nothing.

| Level | Towers | Each rampart | Tower refill chance a tick | Its creeps | Core loot (points) | Each container (points) |
|---|---|---|---|---|---|---|
| 1 | 1 | 100,000 | 1% | none | 1,000 | 500 in 1 |
| 2 | 2 | 200,000 | 10% | 1 of 15 ATTACK | 16,000 | 4,000 in 2 |
| 3 | 3 | 500,000 | 30% | 2 of 25 ATTACK | 60,000 | 10,000 in 3 |
| 4 | 4 | 1,000,000 | always | 4 drawn from: a fortifier (mends 3,000 a tick), 25 ATTACK or 25 RANGED_ATTACK boosted threefold | 400,000 | 50,000 in 4 |
| 5 | 6 | 2,000,000 | always | a fortifier and 8 of 44 ATTACK or 44 RANGED_ATTACK boosted fourfold | 3,000,000 | 360,000 in 4 |

The core itself has 100,000 hits under its rampart. A tower does 600
up to 5 tiles and 150 from 20; a full tower is 100 shots. "Points" are
the game's own measure: each resource has a weight, and amount times
weight adds up to the figure. The core holds factory goods of one
chain (wire, switch, transistor and so on); the containers hold bars,
batteries, composite, crystal and liquid.

## The ways to deal with one

| Way | What it is | Costs | Needs | Verdict |
|---|---|---|---|---|
| Ignore | Do nothing | Nothing | Nothing | Right whenever we work nothing in its room and the loot does not pay |
| Wait | Leave its room until it collapses | The room's income until then | Nothing | The default for a keeper room we work. Hunters and miners now stay through the 5,000 deploy ticks and return the tick the timer runs out |
| Avoid | Nothing walks through its room | Nothing | Nothing | Already so: every keeper room is closed to passing creeps |
| Drain | Stand far off, be shot, heal, until the towers are empty | A healer's time | Level 7 bodies | Worth little: level 1 is dry half the time anyway, level 2 only 7%, levels 3 to 5 almost never. The attack squad is sized for full fire and does not need it |
| Attack, no boosts | Shooters three tiles from the core, healers behind | About 28,000 energy at level 1 | Controller level 8 (three spawns, 25-HEAL healers) | Level 1 only. Level 2 needs 1,650 healing a tick beside one creep; three unboosted healers give 960 |
| Attack, boosted | The same, smaller and stronger | 100,000 to 250,000 energy with the compounds at their worth | Level 7 or 8, labs, 2,000 to 4,000 units of compounds | Level 1 from tier 1, level 2 from tier 1, level 3 from tier 2 |
| Nuke | 10,000,000 on the core's tile | 300,000 energy and 5,000 ghodium | A nuker | Never. It lands after 50,000 of the 75,000 ticks and destroys the loot; level 5 raises its ramparts against it |

Why three tiles from the core: at levels 1 to 3 a tile three from the
core can be two from every rampart, and the stronghold's creeps there
carry ATTACK only and never leave the ramparts. So the squad faces the
towers alone. At level 4 every such tile is beside a rampart, and at
level 5 it is inside the walls.

**Level 4** is possible on paper for a level 8 colony with the
strongest boosts, breaking in through 1,000,000 of rampart that is
mended at 3,000 a tick, under 2,400 from the towers and up to 7,500
from its creeps. The bot does not steer that and says so.
**Level 5 is out of reach**: up to 26,000 damage a tick on one creep.

## What loot is worth

From the shard1 market on 2026-12-26, with energy at about 140 a unit:
container goods came to 0.6 to 10 energy a point (taken at 3), the
core's goods to 0.4 to 2 on a thin market (taken at 1). In energy:

| Level | Loot | Cheapest squad |
|---|---|---|
| 1 | 2,500 | 28,000 |
| 2 | 40,000 | about 126,000 |
| 3 | 150,000 | about 136,000 |
| 4 | 1,000,000 | not attempted |
| 5 | 7,300,000 | out of reach |

So loot alone pays for none of the levels the bot can take, by the 1.5
times it asks for. What tips it is a keeper room we work: at 20 energy
a tick, 60,000 ticks of a stronghold are 1,200,000 energy. Boost
compounds we make ourselves cost less than their market worth, which
the sums do not yet count.

## The rule

`StrongholdPlan.choose` adds up, for each known stronghold within 4
rooms: the loot the squad would bring, plus the room's income from the
kill to the tick it would have collapsed anyway, against the squad
(bodies, lab energy, compounds at their worth). It attacks when

- that is at least 1.5 times the cost,
- the colony is at controller level 6 or more and not under attack,
- the stronghold has deployed and will not collapse before the squad is done,
- storage holds the defence reserve, the squad's cost and 20,000 more,
- a way there exists that keeps out of other keeper rooms and other players' rooms.

Otherwise it does nothing, and `explain("Strongholds ROOM")` lists
every way it weighed with the numbers.

## The attack

1. **Gather.** Squad creeps are wished for below every other wish and
   boosted at the labs if the plan says so.
2. **March.** They meet in the room next door.
3. **Fight.** Shooters take a row three tiles from the core, healers
   the row behind. A shooter walks only with its healers in reach. They
   break the core's rampart, then the core. If any creep falls under
   half its hits, all step back next door, mend and return. After three
   such retreats, or one lost creep, the attack is called off and not
   tried again on that stronghold.
4. **Loot.** Nothing there fights any more. The shooters open the
   containers' ramparts with the life they have left; a cheap ATTACK
   creep follows if they cannot finish and the container pays for it.
   One carrier brings the ruin's and the containers' goods to the
   terminal or storage. Then the creeps are taken apart at home, and a
   boosted one hands its compounds back first.

## Open

- Played in the simulator against a level 1 stronghold only (one tower
  by the game's rules). Levels 2 and 3 need boosts, which the simulator
  does not have: those rest on the sums.
- Invader raid creeps arriving in the room during an attack are not
  fought; the retreat rule is all that answers them.
- Loot is valued at fixed numbers from one day's market.
