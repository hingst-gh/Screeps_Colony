# How the bot works

This guide is for the owner. It says what each part does, why it works that
way, and where to look when you want something changed. It is updated with
every pull request. The history of what each pull request added is in
[`changes/`](changes/), and the picture of what starts what is in
[process-workflow.md](process-workflow.md).

Current state: **core colony**. The bot runs one owned room by itself:
it starts from a bare spawn with pioneers, moves to miners, haulers,
builders and upgraders, builds extensions, containers and towers, and
defends with towers, defenders and ramparts under the conduct rules. It
handles any number of owned rooms the same way, mines neighbouring rooms
and lays roads in its own, but it does not yet claim rooms or build
storage.

## The idea in one paragraph

The bot is built like a small operating system. Everything it does is a
**process**: a small piece of code with one job, such as "run room W24S27"
or "mine source B". A central **kernel** runs the processes each tick, most
important first, and stops starting new ones when CPU gets tight. Processes
start other processes, which forms a tree. You read the tree from the game
console with `tree()` and ask about any line with `explain("name")`.

## The parts

| Part | File | What it does | Why it is built this way |
|---|---|---|---|
| Entry point | `src/main.ts` | Builds the kernel once, then hands it every tick. | Screeps calls one function per tick; everything else hangs off it. |
| Kernel | `src/kernel/Kernel.ts` | Runs one tick: check Memory, make sure the root process exists, run processes in order, run the always-run work, tidy up. | One place controls order and safety, so no process can break the tick for the others. |
| Process | `src/kernel/Process.ts` | The base every process extends. Gives it `sleep`, `ensureChild`, `decide`, and requires `explain`. | Every process is written the same way, and none can be added without being able to explain itself. |
| Process table | `src/kernel/ProcessTable.ts` | The saved list of processes: who exists, who started whom, what each remembers. Kept in `Memory.kernel`. | The game can wipe everything except Memory at any moment. The table is what lets the bot carry on as if nothing happened. |
| Registry | `src/kernel/ProcessRegistry.ts`, `src/processes/registerAll.ts` | Maps a saved type name like `colony` to its class. | Needed to rebuild process objects from the saved table. |
| Scheduler | `src/kernel/Scheduler.ts` | Decides the run order and what gets skipped when CPU is short. | Keeps the important work alive under pressure. See "CPU" below. |
| Profiler | `src/kernel/Profiler.ts` | Tracks the average CPU cost of each process. | Lets the scheduler skip a process it can see will not fit. |
| Memory store | `src/kernel/MemoryStore.ts` | Wipes Memory when its layout version does not match, and cleans up dead creeps. | Reading data in an unknown layout is how bots corrupt themselves. Starting clean is safe because the bot can relearn everything from the world. |
| Logger | `src/kernel/Logger.ts` | Console messages with a level and a name tag; emails you about serious events. | You can turn up detail for one kind of process without noise from the rest. |
| Console tools | `src/kernel/Explain.ts` | `tree()`, `explain()`, `log.level()`. | This is how you read the bot without reading code. |
| Empire process | `src/processes/empire/EmpireProcess.ts` | Top of the tree. Keeps one Colony process per room you own. | Cross-room work will live here. Rooms are added and removed automatically. |
| Expansion process | `src/processes/empire/ExpansionProcess.ts`, rules in `src/expansion/ExpansionPlan.ts` | Founds new colonies: chooses a room, sends a claimer, keeps settlers there until the room stands on its own. | One place decides for the whole account, so two colonies never go for the same room. See "Founding new colonies". |
| Safe route | `src/world/SafeRoute.ts` | Picks the rooms creeps walk through to a room further than next door. | The game's own choice knows nothing of Source Keepers, other players' rooms or zone walls. |
| Colony process | `src/processes/colony/ColonyProcess.ts` | One per owned room. Starts and keeps the room's processes (below) and adopts stray creeps in the room. | Everything a room does hangs under it, so one room is one branch that runs by itself. |
| Tuning | `src/config/Tuning.ts` | Every adjustable number, with a comment. | One file to edit when you want different behaviour. |

### The processes of one colony

All are in `src/processes/colony/`. Each name in the tree ends with the room.

| Process | What it does | Why it is built this way |
|---|---|---|
| Stage | Works out the colony's stage from what it has built. | Other processes read the stage to decide what to order. A damaged colony drops back and recovers by the same rules. |
| Spawn | Reads the standing wishes of the other processes ("keep 2 haulers alive") and makes whatever is most important and missing. | Processes never fight over the spawn. One place decides, and it can tell you the queue and the reasons. |
| Pioneers | Directs do-everything creeps that dig, carry, build and upgrade. Between jobs a partly full one tops up from loose energy within 2 tiles. Orders them only in stage 1 and in an emergency. One extra is ordered per 150 energy lying unused in the room, up to 16 in all. While the controller is level 1 they only fill the spawn and upgrade, because nothing useful can be built before level 2. | Pioneers need nothing else to exist, so they are how a colony starts and restarts. |
| Mining (one per source) | Keeps a miner on each source from the first minutes, as big as the room can build up to 6 WORK. While one miner cannot dig what the source refills (a young room builds 2 WORK), a second stands beside it where there is a tile. Orders a successor when a bigger one becomes possible or the old one nears death, and has the weakest step aside once the others dig it all. In stage 1 what they dig lies on the ground for pioneers to carry. | 5 WORK parts dig exactly what a source refills; the sixth is the margin (`MINING_OVERSHOOT`) so lost ticks leave nothing in the ground. A pioneer digs with one WORK part and walks most of the time, so sources left to pioneers stayed half full. |
| Hauling | Sizes the hauler fleet and gives each hauler a contract: take energy from here to there. Energy is collected only when a recipient needs it; haulers with nothing to move wait in the room's waiting area. | Miners never walk, so something must carry. Reservations stop two haulers chasing the same pile. |
| Build | Places construction sites (source containers, a controller container, extensions, towers) and directs builders. Covers the spawn, towers and storage with ramparts, and from level 3 the tiles beside the controller, so no enemy can stand there to block safe mode. Keeps the walls and buildings an earlier owner left, and removes one only when walking round it would cost more than 20 tiles. | Placement is separate from doing, so layouts can improve later without touching creeps. |
| Upgrade | Keeps the controller upgrading: standard upgraders that stand still by the controller, as many as the budget and the standing room allow, and roaming excess upgraders for what is left. | Surplus becomes progress instead of sitting in containers. |
| Scout | Keeps one 50-energy creep (a single MOVE part) looking at rooms. First the rooms the colony has a use for (next door, rooms that could be claimed, highway rooms), each again after 3,000 ticks. Then the wide sweep: from controller level 2, every room within 5 rooms that the game lets us walk to, each again after 20,000 ticks. No room is left out: a league member's or ally's room is looked at every 6,000 ticks, any other player's room every 30,000, since their towers may shoot the scout. See "Scouting and what is recorded" below. | A room nobody has looked at is never used, and a neighbour five rooms off who is never seen arrives as a surprise. A look costs 50 energy at worst. |
| Observer | At level 8 the colony builds an observer. Every 10 ticks it looks at the room within 7 rooms that has gone unseen longest (224 rooms in about 2,240 ticks). It sees across zone walls and into any room. Scouts are no longer sent to rooms it covers. | The same knowledge without a creep, and of rooms no creep can reach. |
| Outposts | Decides how many remote sources the colony should have, picks them from the scout's notes, keeps a miner and haulers on each, and pulls them home when armed enemies appear. See "Harvesting other rooms" below. | A room with one source cannot grow on that alone. |
| Keepers | Keeps the lairs clear in Source Keeper rooms the colony harvests: one hunter per room kills each keeper as it appears. Does nothing until such a room is worked (level 6 with a pair of hunters, level 7 with one). | Whether a keeper room is worked is one more return-on-investment decision in Outposts, so the hunter is only a cost added there; the fighting is separate so that Outposts stays about digging and carrying. |
| Bank | From level 8, picks a power bank in the highway rooms that is worth its creeps, orders attacker and healer pairs and carriers, and directs them. See "Power: banks and the power spawn" below. | Power is the only way to power creeps. |
| Power | Runs the power spawn: one power and 50 energy a tick into account power level, while storage can spare the energy. | Power only counts once processed. |
| Reserve | Keeps the rooms the colony harvests in reserved when the Outposts process has worked out that it pays, by ordering a reserver each time the reservation runs low. See "Reserving outpost rooms" below. | A reserved room's sources hold twice as much. |
| Defense | Reads the event log for hostile acts, watches for staging, rates the threat, directs towers, moves workers away from attackers, orders and directs defenders, uses safe mode as a last resort. | Asks the conduct rules before any shot. |
| Gates | Lets league members' creeps through the rampart line by making a few ramparts public for the ticks they are needed, and only while no creep of any other player is in the room. Shuts any rampart found public that is not one of its gates. See "Gates for the league" below. | The game has no allies-only rampart, so timing is the whole safety: the process must renew a gate every tick, and the main loop shuts whatever was not renewed. |

### Supporting parts

| Part | File | What it does |
|---|---|---|
| Creep runner | `src/creeps/CreepRunner.ts` | Carries out every creep's task each tick, after the processes. Runs even when CPU is too tight for the processes, so creeps keep working on their last orders. |
| Worker duties | `src/creeps/WorkerDuties.ts` | Gives a WORK-and-CARRY creep its next task: fetch energy if empty, else the first duty on its list with work to do. |
| Bodies | `src/creeps/Bodies.ts` | Body recipes for worker, miner, hauler, upgrader, scaled to the energy available. |
| Adoption | `src/creeps/Adoption.ts` | Gives a colony and a role to creeps the bot has no notes on, by their body. |
| Room view | `src/world/RoomView.ts` | One tick's shared view of a room, plus the reservation tallies. |
| Colony store | `src/colony/ColonyStore.ts` | The colony's section of Memory: stage, spawn wishes, threat level. |
| Spawn choice | `src/colony/SpawnChoice.ts` | The rule for what to spawn next and whether to wait for a bigger body. |
| Matcher | `src/hauling/Matcher.ts` | The rule for which pickup and which delivery a hauler takes. |
| Placement | `src/layout/Placement.ts` | Where extensions, towers and containers go. |
| Conduct | `src/conduct/Rules.ts`, `Conduct.ts`, `HostileActs.ts` | The rules toward other players, the record of each player, and reading hostile acts from the game's log. |
| Intel | `src/world/Intel.ts`, `src/processes/empire/IntelProcess.ts` | Notes on every room the bot has seen and does not own: sources, mineral, owner with level, towers, spawns, stored energy and safe mode, reservation, Source Keepers, power banks, deposits, portals, other players' creeps, danger. A short list of changes (a room changing hands, a new level). Notes not refreshed for 150,000 ticks are dropped. |
| Outpost rules | `src/outposts/OutpostPlan.ts`, `RemotePlan.ts` | Which rooms may be harvested and why not, how many remote sources are wanted, and the arithmetic of whether a harvester pays for itself. |
| Tower plan | `src/defense/TowerPlan.ts` | What each tower does this tick. |
| Stages | `src/config/Stages.ts` | The stage definitions. |

## Stages

| Stage | Entered when | What happens |
|---|---|---|
| 1 Bootstrap | a spawn and little else | Pioneers do everything: fill the spawn, build 5 extensions, upgrade to level 2. |
| 2 Foundation | level 2 and 550 spawn capacity (5 extensions) | One full miner per source on a container, haulers, builders while there is building, upgraders fed from a container by the controller, towers at level 3. |
| 3 Developing | storage built | Storage as the hub, links, ramparts, outposts. |
| 4 Established | terminal built | Minerals, labs and boosts, factory, selling, sharing between our rooms; a second spawn at level 7. |
| 5 Mature | level 8 | One upgrader at the game's limit, three spawns, six towers, observer, power spawn, stocked nuker. |

Type `stages()` to see each colony's stage.

## How creeps get work

1. A process decides and writes a **task** into the creep's memory: what to
   do, to which object, who ordered it and why.
2. After all processes have run, the creep runner performs every task.
   Then every creep that has to walk takes its step (see "How creeps walk").
3. When a task is finished, or its target is gone, the task is deleted and
   the creep's process gives it a new one on its next run.

`why("creepName")` prints the task, who gave it and the reason.

## How spawning is decided

Each process leaves a standing wish with a priority. The spawn serves the
most important unfilled wish:

| Priority | Wish | When |
|---|---|---|
| 100 | 1 pioneer | Emergency: no creep alive can carry energy to the spawn |
| 90 | first hauler | Stage 2 and no hauler alive |
| 80 | miner, one per source | Stage 2 |
| 70 | more haulers | Stage 2, sized to carry what the sources produce. The round trip is counted tile by tile: a loaded hauler takes 1 tick on a road, 2 on plain ground and 10 in a swamp, so without roads a trip is three times the path. One more is kept for 500 ticks whenever 1,000 energy lies on the ground while somebody waits for energy and no hauler is free (change note 0101). A room with storage never stands on one hauler: where the count comes to one, a small second (four sets) is kept, since the count covers sources and upgraders but not refilling the spawn, extensions and towers. A source container full to the brim while somebody waits counts as a backlog at once and brings one more. |
| 65 | miners, up to two small ones per source | Stage 1, once two pioneers are alive (55 before that) |
| 60 | pioneers | Stage 1 |
| 50 | builders | Stage 2, only while there are construction sites |
| 57 | 1 scout | The colony wants remote sources and a neighbouring room has not been seen recently |
| 53 | the first standard upgrader | When no standard upgrader still counts (none alive, or the only ones so near their end that a successor is due): energy brought home is worth nothing while nobody spends it |
| 51 | the first hauler of a remote source that is being dug | While the source has a living miner and no hauler that still counts: its container fills in about 200 ticks and the rest decays on the ground. Later haulers of the same source stay at 45 The road hauler of a paved source ranks the same: it is often the only hauler there, and at the usual 45 its successor was started after it had died (change note 0261). |
| 50.5 | the reserver of a room we dig in, when the reservation is about to lapse | Less than half the renewal margin left by the time a reserver ordered now would arrive (or, with one CLAIM part, no reserver that still counts): a lapsed reservation halves the room's sources. Otherwise reservers stay at 49 |
| 50.3 | home haulers beyond the first two | While two home haulers that still count are at work: a missing remote miner (52), the first hauler of a dug remote source (51) and a due reserver (50.5) are made first. A source dug with no hauler loses its energy for good, while a third home hauler only moves energy that is safe in storage (change 0248; it stood at 51.5 before). With fewer than two, haulers stay at 70 |
| 46 | remote miner, one per remote source | A remote source is in use and the home room is not under attack |
| 45 | remote haulers, per remote source | The same |
| 44 | 1 scout for the wide sweep | Level 2 or more, no threat, no scout alive, and a room within 5 has not been seen for 20,000 ticks |
| 40 | standard upgraders | Stage 2: as many as the upgrading budget calls for, up to the tiles in reach of both the controller and its container |
| 30 | excess upgraders | Stage 2: only for budget the standard ones have no room for, up to 6 creeps |

Wishes at 90 or above spawn at once with whatever energy there is. Others
wait until the room can afford the full-size body, for at most 150 ticks.
While a spawn waits like that, it may make one small creep from further
down the list (300 energy and 30 ticks at most), once for each wait, and
never while the wish that waits belongs to a crew that brings energy in
(change 0197).
A creep close to dying of age no longer counts, so its replacement is
ordered early. How early is worked out per creep: the time to build it,
plus the walk to its work at its own speed, plus 15 ticks
(`src/creeps/Lifecycle.ts`), plus its wait at the spawn: replacements
are lined up by when each falls due, and one whose turn comes late,
because the spawn is still making something or others fall due just
before it, is ordered that much sooner (150 ticks at most). `explain("Spawn W24S27")` shows the queue. Every process that counts its own crew (mining, the remote haulers of a source) uses the same answer, lead plus wait, as the spawn: when they differed, mining took an old miner and its early successor for a crew of two and the spawn made a third.

## What the spawn is used for

Every creep is made for a job: pioneer, miner, hauler, builder, upgrader,
defender, scout, or one particular remote source. The colony keeps books
per job (`src/colony/SpawnLedger.ts`):

- how many creeps were made, the spawn time they took (3 ticks per body
  part) and the energy they cost;
- for each remote source, the energy its haulers handed in at home;
- the energy dug from the room's own sources.

The books cover the last 1,500 to 2,000 ticks, about one creep lifetime,
in periods of 500 ticks (`LEDGER_PERIOD_TICKS`, `LEDGER_PERIODS`).

`usage()` prints two views. **Planned** is the share of the spawn's time
needed to keep every standing wish filled for good, split into upkeep
(pioneers, miners, haulers: what the room cannot run without), growth
(builders, upgraders), remote work and defense. **Measured** is what
really happened: how busy the spawn was, energy in and out, and for each
remote source its cost, what it brought home, the net, net energy per
spawn tick, and how that compares with the forecast it was chosen on.

**How the queue uses it.** Wishes are still served by priority, with
upkeep above remote work. On top of that, the plan may fill at most 70%
of the spawn's time (`SPAWN_BUSY_MAX`); the rest is margin for
emergencies, defenders and waiting for energy. A remote source whose
crew would push the plan past that is not crewed, nearest sources first,
so the room's own upkeep always has the spawn time it needs. Remote
sources themselves are ranked by forecast net return on whichever is
scarcer, energy or spawn time (`OutpostPlan.scarce`), and builders and
upgraders keep their fixed priorities.

## Harvesting other rooms

A colony aims for a set income, counted in full sources: 2 in stage 1 and
3 from stage 2 (`INCOME_TARGET_SOURCES`). A source in a room nobody has
reserved refills half as fast as one of your own, so it counts as half.
A room with one source therefore looks for 2 remote sources in stage 1
and 4 from stage 2; a room with two looks for none in stage 1 and 2 from
stage 2. It never takes more than 4.

**In what order.** Remote sources are crewed one at a time, best forecast
return first.
A source that has no creeps yet gets none ordered while a nearer source
is short, so the first is earning before the spawn pays for the
second. A source that is already being worked always replaces what it
loses. A source that has no miner yet also waits while an extension
could be finished for less energy than its missing creeps cost, because
the extension makes every later creep bigger. Once its miner is digging,
its haulers are no longer held back. The rule is `OutpostPlan.staffing`, and
`explain("Outposts <room>")` says which source is waiting and why.

**Which rooms.** Every room a scout has looked at, next door or not.
Every source in them is scored by the same return, and the best returns
win. A source in a corner room, or two rooms off, is taken ahead of one
next door when it returns more. The return falls with every tile of the
walk, and that is the only limit: a room so far off that a full source
at its nearest tile would not pay is not looked into. For a room beyond
next door the walking route must exist and must not cross a room our
crews keep out of (another player's room, Source Keepers); the crew
then walks through the rooms the route was measured through, and comes
home when armed enemies are seen in any of them. While remote sources
are wanted, scouts keep the corner rooms and every promising room
further off looked at every 3,000 ticks. Guards are sent to a room
further off where we dig, as to a room next door.

A creep crossing a room on the way steps off the edge tile it arrives
on at once, then walks to the nearest tile of the edge that leads on.
Standing on an edge tile would carry it back out (change 62).

A source in use gives way to one not in use only when the new one's
forecast return is 1.3 times better. Its crew walks over. A source
whose road has been started is never given up this way.

A room is not used when:

- another player owns it or has reserved it;
- it is a Source Keeper room or holds an Invader stronghold;
- a player who has attacked you works there (the bot does not move in
  on them; where it already harvests it stays);
- armed enemies were seen there and no creep of ours has seen it clear since;
- it does not pay. Your rule: worked with a container under the miner
  and no road, the energy expected home over the miner's life must be at
  least 1.5 times the cost of the miner and haulers plus the container's
  upkeep. Building costs are not part of this return.

**Sharing with other players.** A room another player works without
having reserved it is shared, not given up. Where their diggers stand
at a source, only your part of its energy is counted (your WORK parts
over everybody's) when the bot decides whether the source pays and how
big a miner to send. The bot does not reserve a room it shares, because
a reservation would stop the other player digging there. A tenth of what
your miner digs at a shared source is handed to one of their creeps at
the source, 100 energy or more at a time, as thanks. If they turn
hostile the gifts stop and the usual danger rules apply. A room they
have reserved cannot be dug in at all: the game refuses it.

**Who does the work.** Each remote source gets one *remote miner*, which
walks there and digs for the rest of its life (up to 3 WORK, one CARRY,
one or two MOVE), and *remote haulers* that collect what it digs and
carry it home. The number of haulers follows from the real walking route
and what the miner digs, up to 5.

**The container.** When the miner reaches its source, a container site is
placed under it. The miner builds it with one load of its CARRY every 50
ticks (`REMOTE_CONTAINER_BUILD_EVERY`), about a quarter of what a small
miner digs, so haulers still bring most of it home meanwhile. Once it
stands, what is dug goes into it and no longer decays, haulers collect
from it, and the miner mends it when it falls under 90% of its health
(`REMOTE_CONTAINER_REPAIR_BELOW`). A container in a room nobody owns
loses 5,000 hits every 100 ticks, which costs about 750 energy per miner
lifetime; that upkeep is in the source's return.

**Swamp on the way.** The forecast counts the route's swamp tiles that
have no road on them. A loaded creep needs five times as long over
swamp as over open ground, so those tiles lengthen every round trip,
call for more haulers and lower the source's return; a source can fall
under the 1.5 needed because of them. A road the whole way takes the
slowness away, so on a swampy route the road shows a bigger gain and a
shorter payback. As swamp tiles get their road (they are built first)
the count falls and the forecast improves.

**A miner's idle time.** A remote source holds 1,500 energy per 300
ticks while the room is not reserved, and a miner with 3 WORK parts digs
that out in 250. Until the source refills the miner works on its
container instead: it builds it, or mends any damage, with what it
holds, and when it holds nothing it takes a load from the pile at its
feet (to build) or from the container (to mend, once a full load's worth
of damage is there). While the source still has energy the slower pace
of one load per 50 ticks applies, so haulers keep getting energy.

**The road, gate 1: the ongoing return.** For each source the return is
worked out a second time with a road the whole way: trips at full speed,
the fewer haulers that needs, one hauler with a WORK part, and the
road's upkeep from decay and traffic. Building cost is left out. The
road is wanted unless the return drops; the two returns are compared to
the nearest tenth (`RETURN_DECIMALS`), and "the same" counts as wanted,
because a faster route also delivers more evenly.

**The road, gate 2: the building cost.** Roads that are wanted are built
one at a time. The energy still needed to finish a road (tiles that
already have a road cost nothing) is divided by the net energy the road
gains per tick; the quickest payback is built first. A road is only
started when that payback is at most `ROAD_PAYBACK_MAX_TICKS` (100,000
ticks, about 5 days). A road over the limit, or one with no energy gain
and so no payback, waits; it is worked out again every time the plan is
refreshed, so bigger creeps or tiles shared with a finished road can
bring it under the limit later. `explain("Outposts <room>")` shows the
payback for every road and says when one is waiting. Remote roads are built from
stage 2.

**A way round.** Some rooms are divided: the part a creep comes into has
no way, inside the room, to the tile it is going to. A travelling creep
checks this once on coming in. If so it walks out through the
neighbouring room and back in by another opening, and nothing turns it
round at the border on the way (`CreepRunner.wayRound`). Guards use the
same way round for a target they cannot walk to inside the room.

**A shut room.** No new miner or hauler is ordered for a source whose
room, or a room on the way to it, is unsafe. The crew it has waits at
home; a new one would only wait beside it.

**No last load.** A creep of the home room with under 50 ticks to live
takes no new load of energy it would have to carry somewhere: it would
die with it. What it already holds it still delivers or spends.
A home hauler with under 200 ticks left is given only what it can
finish: no pickup it could not carry on from, and no delivery it would
die on the way to (a loaded hauler is counted at two ticks a tile).
What it holds then goes to the nearest recipient within its reach, or
into storage. The same sum is checked again on every tick of the
trip (change 0244), because a stop on the way eats the margin: one
hauler got a 12-tile delivery with 34 ticks to live, stood ten ticks
beside storage and died with 1,250 aboard one tile from the upgraders'
container. A delivery that no longer fits is dropped and the load goes
to something nearer or into storage. And a delivery that would
leave energy in the hauler is only taken when its life also covers the
way on to storage from there (change 0245): one hauler loaded 1,500
with 53 ticks to live, handed it out 50 at a time, each hop short
enough by itself, and died five tiles from storage with 750 aboard.

**Energy piling up at home.** A room without storage that holds 4,000
unused energy takes on no further remote source. With 8,000 it winds
one down, the one with the lowest return: that source's crew works on
until it dies of age and is not replaced for 1,500 ticks. Nothing is
taken apart for this.

**The last hauler has to pay** (change 0239). The number of haulers
for a remote source is what carries all it digs, but the last of them
is only ordered when what it adds over the miner's working life is at
least 1.2 times what its place costs (`REMOTE_HAULER_MORE_RETURN`).
The reason: at sources past about 65 tiles the second hauler cost 1.5
energy a tick and brought 0.5. Such a source runs with one hauler less
and leaves a little in its container.

**A small hauler for what is left behind** (change 0250). The plan
counts a round trip as the walk both ways plus ten ticks. A real one
also has the loading, the hand-over at home, the border and the road
mended on the way. So each remote hauler's round trip is measured,
from one emptying at home to the next. Where a paved source's road
hauler alone is seen to leave 1 energy a tick or more of what is dug
behind, one small hauler sized to the rest is added, if it brings
more than it costs. One source 70 tiles off was planned at 9.5 of 10
a tick with one hauler and really got 7.3, a round every 190 ticks;
its container stood full with up to 2,000 on the ground. The extra
one there is 10 CARRY and 5 MOVE for 750 energy.
`explain("Outposts ROOM")` shows the measured round.

**A hauler's last trip.** A remote hauler standing at home only sets
out when it has a whole round trip plus `REMOTE_TRIP_MARGIN_TICKS` (30)
left to live. One that has not stays home, so it does not die on the
way and leave its load on the ground in another room. Its successor is
ordered early enough to be made by then. The loaded way back is counted
a quarter longer than its tiles (`REMOTE_RETURN_MARGIN`), because the
real walk is. The same sum is checked while the hauler is away: when
its life is down to the loaded walk home plus that margin, it turns for
home at once with whatever it carries. And a hauler holding part of a
load beside the source carries it home after `REMOTE_WAIT_MAX_TICKS`
(100) of waiting, instead of standing there until it is half full.

**A started road is kept.** The two gates decide only whether a road is
started. Once building has begun, the road is finished before any other
road is started, and it is kept and mended for as long as its source is
worked, even if bigger creeps later make the return with it lower than
without. What was spent is not left to wear away, and a road also speeds
up everything else that walks it, defenders included. If the source
itself is given up, nothing more is spent on its road.

**Who builds and mends the road.** Sites are placed 3 at a time: the
road's swamp tiles first, then the rest, each from the drop-off point
outward. A loaded hauler takes five times as long over swamp as over
open ground, so a swamp tile saves the most walking for its cost. In the home room builders build them and
builders and towers mend them. Outside it, one of the source's haulers
is made with a WORK part: on its way home with a load it walks to the
road site closest to done (the nearest among equals) and puts the load
in, so tiles are finished one after another, and it mends the road under
its feet as it walks. Once the road is finished the crew is sized for the
faster trip.

**Where the energy goes.** To the colony's drop-off point. The build
process plans where storage will stand as soon as there is a spawn, and a
container on a tile touching it. That container is built in stage 2
together with the source containers and takes deliveries until storage
can be built at controller level 4; then storage takes over and nothing
else changes. Before the container exists, remote haulers top up the
spawn and extensions and put the rest down on the container's tile, where
pioneers collect it. Home haulers also empty source containers into the
drop-off container when nobody else needs the energy, and take from it
for the spawn, towers and upgraders.

### How many remote sources

In stage 1 a colony looks for the sources its income target asks for.
From stage 2 that target is only a floor: the colony looks for as many
remote sources as its spawn has free time to crew (a usual crew is a
miner and three haulers) and the account has free CPU to run (0.8 CPU a
source, once CPU has been measured), up to 8. The spawn's time is
counted two ways and the smaller holds: usual crews into the time the
room's own creeps leave, and the sources held plus what is left after
the crews as they really are, reservers included (change 0177).
A crew is counted at what the colony's own crews take on average
(change 0185). A source
already held is not given up by this count, so one more is only taken
once the spawn's time has carried it for 100 ticks without a break
(change 0181). Whether each source pays
is still decided source by source, and a crew that does not fit the
spawn's time is not ordered. `explain("Outposts ROOM")` gives the count
and what set it.

More than the income target asks for is looked for only while the
remote sources already worked have, on the books of the last 2,000
ticks or so, brought home at least what their crews cost. A forecast
that does not come true is not doubled down on; `explain("Outposts
ROOM")` then says "no more for now" with both numbers.

Income comes before optional spending. The free time is counted without
the roaming upgraders that only spend energy nobody else is using: if
they counted, a colony with spare energy would give up the remote
sources that bring it in. And a remote source with creeps at work keeps
ordering replacements even when time is short; only a source nobody
works yet is refused for lack of spawn time.

### One colony per remote source

With more than one colony, a remote source is worked by the nearer one.
A colony that already works a source keeps it unless another of ours is
nearer by more than 15 tiles of walking (`REMOTE_SHIFT_MARGIN`), and
always keeps it once it has started a road there. A source nobody works
is left to a clearly nearer colony that is still looking for one. A road
that is finished holds a source for the colony that built it. One that
is only started holds it too, except against a colony that is far
nearer (the holder more than 1.5 times as far): the few sites placed
are not worth a walk nearly twice as long for every load. When a
source changes hands, its miner and haulers go over to the new colony
with it.
`explain("Outposts ROOM")` says "left to our colony X" for such a source.

### Reserving outpost rooms

A source in a room nobody has reserved holds 1,500 energy each refill; in
a room reserved by you it holds 3,000. From stage 2, the Outposts process
works out for every room it harvests in whether reserving pays, by the
same 1.5 rule as the sources themselves, applied to the difference:

- **extra energy**: what the room's worked sources would bring home at
  3,000 each, less what they bring at 1,500;
- **extra cost**: the reserver (spread over a miner's life), the bigger
  miner (6 WORK instead of 3) and the extra haulers.

If the extra energy is at least 1.5 times the extra cost, the room is
reserved. A reserver is CLAIM and MOVE in pairs, 650 energy a pair, and
lives 600 ticks. Each CLAIM adds one tick of reservation per tick while
the reservation runs down by one, so **two CLAIM parts are the least that
gets ahead**: the spawn needs 1,300 capacity. One reserver adds about
1,100 ticks. The Reserve process orders the next only when the
reservation would be down to 300 ticks by the time it arrives, so no
creep stands at the controller all the time.

The bar for reserving is 1.2 (`RESERVE_MIN_RETURN_IDLE`), whatever
the spawn's load. It used to be 1.5 unless a fifth of the spawns' time
was unused; but two rooms that had lapsed stayed unreserved at "1.3"
with the spawn 60% busy, after bringing 1.9 and 1.8 times their cost
while reserved, so the sums already carry that margin (change note
0265). A room that is reserved already is kept
down to nine tenths of the bar, so it does not flip between reserved and
not. `explain("Reserve ROOM")` names the bar that applied.

Two more rules keep the decision from undoing itself (change note
0260). A room reserved already keeps the lower bar whatever the
spawn's free time: the reserver and the larger crew the decision
orders use up that free time themselves, and a spawn short of time
gives up its weakest source, it does not halve the ones it keeps
(change note 0262: dropped at a busy spawn at "1.3", the same rooms
had measured 1.9 times their cost while reserved). And a decision to reserve stands for 1,500 ticks
whatever the sums say in between, since the reserver is paid for by
then; only a reason other than the return (a partner digging there,
no source worked) ends it sooner. Before, a season room decided to
reserve at 1.3, dropped the room as "under the 1.5 needed" once the
crew was counted, and decided again: five reservers in 1,700 ticks,
each sent home with life left, the room reserved in 1 of 16 looks.

Before the spawn has 1,300 capacity (level 3), one CLAIM part can still
hold a room: it keeps pace with the countdown, so the room stays
reserved as long as a reserver stands at the controller. Where that
pays, one stands there and the next is made in time to arrive before
it dies (change note 0055).

The bigger miner is ordered as soon as reserving is decided. Hauler
numbers follow once the sources are seen to hold more.
Reservers come home, and none is ordered, while armed enemies are in the
room or the home room is under attack. `explain("Reserve W24S27")` shows
each room, its return and the ticks left.

**When it gets dangerous.** An armed Invader, or an armed creep of a
player who is Hostile, sends the miner and haulers in that room home at
once. The room then stays closed only until it is seen clear, and the
colony goes and looks: a scout of one MOVE part is made at once, ahead
of new harvesters, since every closed tick costs income.

- **Invaders** are passing events, not a lasting threat. They do not
  leave a room, so one look at the room is enough: seen empty of them,
  it is open again at once. An Invader hitting one of your creeps is not
  a player's attack and adds no waiting time. For the same reason the
  crew only steps out for them: it waits four tiles inside the first
  safe room on its way and walks back the moment the room is clear
  (`REMOTE_WAIT_FROM_EDGE`). Only a hauler with a load carries it home.
  Before this, a crew walked to the spawn and back, and a source 91
  tiles out stayed undug 623 ticks after an Invader that lived 93
  (change 0175). The source also keeps its place on the colony's list
  while its room is closed for Invaders, so no other source is taken
  up in its stead (change 0184).
- **A Hostile player's fighters** may only have stepped over the border.
  The scout looks at the room and at each room next to it that can be
  entered. All seen clear: open again at once. Fighters seen: the scout
  keeps 5 tiles away, the room stays closed, and the round starts again
  when they are gone. A scout that is shot counts as enemies seen, and
  another is sent after 100 ticks.
- A room closed again within 1,500 ticks of its last closure gets two
  rounds before the crew goes back, so a raider stepping in and out does
  not send full crews back and forth.
- If no scout gets through, the room opens by itself 500 ticks after
  the last Invader sighting or 750 after a player's fighters.

`explain("Scout ROOM")` says which rooms are closed, what the scout has
seen clear so far, and when a room was opened again. An attack by a
player on one of your creeps there is a hostile act like any other.

### Guarding the rooms next door

The Guard process deals with the game's own Invaders in neighbouring
rooms that have sources. It never fights other players.

- **Invader creeps.** From the notes on the group (its ATTACK,
  RANGED_ATTACK and HEAL parts and its health) it works out how many
  guards would win: their damage must beat the group's healing, and the
  damage they take before the group is dead must stay under 70% of their
  health. One or two guards are sent without further sums.
- **What a squad is made of.** Four kinds of creep, each built from
  sets of parts:
  - *guard*: close combat with some reach. A set is 3 ATTACK, 1
    RANGED_ATTACK and 4 MOVE (590 energy, 100 damage a tick), up to 6
    sets.
  - *close fighter*: 1 ATTACK and 1 MOVE a set (130 energy, 30 damage a
    tick), up to 10 sets. The most damage for the energy, but it must
    reach its enemy.
  - *ranged guard*: 1 RANGED_ATTACK and 1 MOVE a set (200 energy, 10
    damage a tick from three tiles), up to 10 sets. It steps back from
    anything that strikes hand to hand.
  - *healer*: 1 HEAL and 1 MOVE a set (300 energy, mends 12 a tick
    beside a creep or 4 from a distance), up to 10 sets. It keeps beside
    the fighters and mends the most hurt.
  Any of them can carry TOUGH parts in front, each with a MOVE of its
  own (60 energy the pair): 200 hit points that take the first blows,
  at a fraction of what a fighting set costs.
- **The order of the parts.** Every fighting body is built TOUGH first,
  then all its MOVE, then its weapons, with RANGED_ATTACK behind ATTACK
  and HEAL last of all. The game destroys parts from the front, and a
  destroyed part still weighs at every step, so a hurt creep never gets
  lighter: it either loses speed first and keeps every weapon to its
  last 100 hit points (MOVE in front), or keeps its speed and loses its
  weapons (weapons in front). Played through 156 whole fights of 13
  kinds on road, plain and swamp, MOVE in front won 100, weapons and
  MOVE alternating 91, weapons in front 70 (`test/combat/PartOrder.test.ts`).
  The squad chooser's fights count this slowing too, for both sides.
- **Which squad goes.** Every mix of the four kinds up to six creeps is
  a candidate. With each kind at the largest body the room makes, they
  are played in the battle model from the cheapest up, against the enemy
  creeps as they were seen one by one, until one wins. A mix whose
  damage could not get through all the group's healing with 30% to
  spare is not even played (`src/combat/SquadPlan.ts`).
- **Bodies cut to the fight.** The winning squad's bodies are then cut
  down: for each kind the fewest sets that still win, and for close
  fighters and guards one more set swapped for TOUGH where that still
  wins. A squad with close fighters must also win, or at least lose
  nobody, against a shooter that backs off from a fighter whose MOVE
  parts are going (change 0185). A cut-down body has to win against a harder version of the
  group, with half again the hit points and a quarter more fighting
  parts, so the squad keeps a margin. Other mixes with no more creeps
  are cut down the same way where they could come out cheaper, and the
  cheapest goes. So a large room no longer sends its 3,540-energy guard
  against one small Invader. A group that only gets weaker keeps the
  squad chosen for it for as long as it is seen (change 0176). The same choice is made for Invaders and
  for a hostile player's force; against a player's raiders the squad is
  ranged guards and healers only, because raiders keep away from close
  fighters.
- **Is the room worth a fight?** A squad that costs no more than two
  guards goes without further sums. A dearer one is sent when it costs
  no more than what the room's sources (and those reached through it,
  for all our colonies) bring in the time won. For Invaders that time
  runs until the last of them dies of age; for a player's force it is a
  creep's life, because they come back. The time to make the squad and
  walk there is taken off. Otherwise the room is waited out, and
  `explain("Guard ROOM")` gives the squad, its cost and the gain.
- **By hand.** `squad("ROOM", guards, ranged, healers, fighters)` sets
  the mix for a room yourself, each creep as large as the room makes it.
  To set bodies too, give a list with `[how many, sets, TOUGH]` for a
  kind: `squad("ROOM", { guard: [2, 3, 4], healer: 1 })` is two guards
  of 3 sets with 4 TOUGH in front and one full-size healer (the words
  are `guard`, `ranged`, `healer`, `fighter`). For guards and close
  fighters a fourth number gives HEAL parts of their own at the back (at
  most 3, 300 energy each) and the word `"split"` puts half their
  weapons in front of the MOVE parts:
  `squad("ROOM", { fighter: [2, 6, 2, 1, "split"] })`. Sizes are cut to what the
  room can make and to 50 parts. The squad goes whatever it costs when
  enemies we may fight hold that room, and `explain` says how the battle
  model expects it to do. `squad("ROOM")` takes the setting off,
  `squad()` lists them.
- **Together.** A squad waits at home until all its creeps are made and
  then goes in as one. A replacement follows the others.
- **Help from a sister.** A colony that cannot answer a group says so,
  and a colony of ours within two rooms of the place makes the same
  choice with its own, larger creeps.
- **One squad from two colonies.** A squad of two or more creeps is
  shared with a colony of ours within three rooms of the place that has
  a spawn and no trouble of her own. The colony that answers plans the
  squad; the creeps are shared out turn about, dearest first, and the
  sister only gets bodies her spawn can make. The squad stands in about
  half the time and neither room pays for all of it. Where no squad of
  six wins, one of seven to twelve is tried with a sister to help.
  Nobody leaves until the whole squad stands; then the part with the
  longer way goes first (50 ticks a room), so both arrive at about the
  same time. A sister who has not made her part within 600 ticks is
  not asked again for 1,500, and the planning colony makes it all.
- **During the fight** the squad chosen is kept while the group only
  gets weaker; nothing is worked out anew as enemies fall.
- **Staging: nobody goes in alone.** A squad of more than one creep
  acts only while it is complete. It gathers at home, walks to the
  room before the target where that is not home, and goes in when all
  of it stands there; the first through the door waits just inside for
  the rest unless an enemy is close. Standing there means within 3
  tiles of the first of the squad in that room
  (`GUARD_GATHER_RANGE`, change 0241), and a mate further off walks
  up to it. The reason: being in the same room was counted as
  gathered, so of two guards from two colonies the first set off when
  the second stepped in 15 tiles behind, and they met the enemy 16
  ticks apart. When the squad loses a creep, the
  rest pull back to the staging room and a replacement waits with
  them. Meanwhile the enemy is weighed again: a group that has killed
  a guard of ours is counted 50% stronger for each guard lost (up to
  three, for 1,500 ticks), so the next squad is larger. The same is
  counted, without waiting for the death, when a close fighter has not
  got beside its target for 12 ticks and would die before our shooting
  kills it (the 12 ticks run only while the target is within 3 tiles
  and no nearer than when the count began, so the walk up to it and an
  enemy that comes closer are not counted, and a loss is counted only
  when the shooting would kill the guard before old age does): an Invader that only shoots keeps two to three tiles off
  and wears such a guard down. They go in
  when the squad then wanted is complete. Creeps kept waiting in the
  staging room for 600 ticks come home and wait there. A squad made
  by two colonies follows the same rule: the creeps of both are
  counted, and each part stages in the last room of its own way.
- **How an enemy is played in the battle model.** At full speed on
  plain ground, with no more parts than its hit points stand for
  (boosted parts are folded into fewer, stronger ones). An enemy that
  shoots and cannot strike keeps away from every close fighter of
  ours, slowed or not, so a squad with close fighters is also played
  against an enemy that backs off, and must win that too.
- **What is counted of an Invader.** Its parts at their boosted worth,
  all its hit points (a creep with WORK or spare MOVE parts keeps its
  weapons longer than its weapons alone suggest), and boosted TOUGH in
  front with the share of damage it lets through.
- **A guard with no weapon left** (no ATTACK, RANGED_ATTACK or HEAL
  part working, and no healer of ours beside it) walks home and is
  taken apart at the spawn, so that a whole one is made in its place.
- **Fighters that heal themselves.** A close fighter or guard can
  carry one or two HEAL parts of its own at the very back, each with a
  MOVE, 300 energy the pair. The game lets a creep strike in close
  combat or heal in one tick, not both, so it strikes when an enemy is
  beside it and heals itself (or a hurt creep of ours beside it) when
  none is: out of reach the heal costs nothing, and what it mends
  first are the MOVE parts that bring it back into the fight. After
  the fight it mends the rest, where a creep without healing stays as
  broken as the fight left it. For a squad without a healer the
  chooser weighs both: what the squad costs plus what the fight uses
  up (creeps that die and, with no HEAL in the squad, the parts the
  survivors are short of). HEAL parts go on where that sum is lower.
  The squad line then says "1 HEAL of its own".
- **The part order is chosen with the squad.** Fighting bodies are
  built TOUGH, MOVE, weapons: that keeps the weapons longest. Its weak
  spot is a creep that has lost its MOVE parts and is left standing out
  of reach, doing no damage at all. A healer in the squad gives the
  MOVE back; without one, weapons on both sides of the MOVE parts
  (TOUGH, half the weapons, MOVE, the other half) lose weapons and
  speed turn about and win more often. So for the close fighters and
  guards of the squad it settled on, the chooser plays both orders
  against the harder group, once with the enemy acting as expected and
  once with the enemy stepping away from whoever is slowed, and takes
  the split order only where it does better by a twentieth of the
  squad's price and still wins the expected fight. The squad line then
  says "weapons on both sides of MOVE". Healers and ranged guards keep
  MOVE in front.
- **Boosted squads.** Once the home room has labs and storage, the
  chooser is also offered what the labs can spare: for ATTACK,
  RANGED_ATTACK, HEAL and TOUGH parts the strongest compound the room
  holds beyond 600 of each (kept for its own defenders) and beyond what
  waiting creeps were promised. It then looks twice, once with plain
  bodies and once with boosted ones (a boosted part does 2, 3 or 4
  times its work; boosted TOUGH lets 0.7, 0.5 or 0.3 of the damage
  through), and sends the cheaper winner. A compound is counted at 2, 4
  or 8 energy a unit by tier, plus the labs' 20 energy a part, so a
  boosted squad goes when no plain one wins or when it saves more
  energy than its compounds are reckoned to be worth. A squad that
  needs more of a compound than can be spared (30 a part) is not
  considered. Fresh from the spawn each such creep goes by the labs
  and counts as standing only once boosted. If the labs cannot do it
  within 300 ticks the creep goes as it is, and for 1,500 ticks squads
  are chosen without boosts. A boosted squad is made by one colony
  only. `explain("Guard ROOM")` names the compounds in the squad line.
- **Invader cores.** A level 0 core only reserves the room's controller,
  which stops all harvesting there. One guard is sent to destroy it.
  Higher levels are strongholds and are left alone.
- **The guard.** Sets of 3 ATTACK, 1 RANGED_ATTACK and 4 MOVE, two sets
  at 1,300 capacity. Close combat does the most damage for the energy;
  the ranged part reaches enemies that keep away. It goes for healers
  first, then the nearest. With nothing left it waits in the room, which
  keeps the notes on it fresh.
- Guards are made ahead of remote crews and of a further home hauler
  (after miners and the first hauler; change 0183), and not at all while the home
  room is under attack or before stage 2.

- **A hostile player's raiders.** In a room where we dig, or dug until
  5,000 ticks ago, the fighting creeps of a player who has attacked us
  before are answered too. These guards are ranged only (RANGED_ATTACK
  and MOVE in equal numbers): they shoot from three tiles and step back
  from anything that can strike in close combat. They are ordered while
  the raiders were seen within 1,500 ticks and no enemy is inside the
  home room. More than two go only when the evaluation above says the
  room is worth it. A Neutral player's fighters, an ally's or a league partner's are
  never fired on.

`explain("Guard W24S27")` shows what is known next door and what was
ordered or why not.

`explain("Outposts W24S27")` shows how many sources it wants and why, and
for every neighbouring room either the trip estimate or the reason it is
not used. `explain("Intel")` lists everything known about other rooms.

## Source Keeper rooms

The rooms around the middle of each sector have three sources of 4,000
energy (an owned room's hold 3,000), a mineral, and no controller. Each
source and the mineral is guarded by a Source Keeper that comes out of a
lair. A colony harvests such a room once its spawn can make a creep that
beats a keeper (level 7), or two that beat it together (2,300 energy,
level 6), it has storage, and the room pays with those creeps counted.

The rules, from the game engine's own code:

- **The keeper.** 5,000 hits, 10 ATTACK and 10 RANGED_ATTACK behind 30
  parts of armour. It walks from its lair to its source and stays
  there. Each tick it strikes the weakest creep beside it for 300 and
  shoots the weakest within 3 tiles for 100. It never chases and never
  heals.
- **Striking back.** A creep struck hand to hand strikes back with all
  its ATTACK parts. That works for both sides, so a fighter with 20
  ATTACK hurts a keeper for 1,200 a tick, not 600, and takes 700.
- **The lair's clock** starts when its keeper is first hurt, not when
  it dies. 300 ticks later a fresh keeper appears.

How the bot works such a room:

- **Whether it pays** is decided in Outposts, like every remote source.
  Each source is scored with a miner big enough to dig its 4,000 in the
  ticks it is not standing clear. Then the room is judged whole
  (`KeeperPlan.room`): the sources that would be worked, the hunter's
  cost for the whole room, and a fifth of the income taken off for the
  time Invader groups keep the crews at home (`KEEPER_RAID_UPTIME`, a
  guess). The Keepers process counts the ticks a worked keeper room is
  unsafe; once 20,000 room-ticks are counted, the counted share is
  used in place of the guess (never under 2 percent or over half), and
  `explain("Keepers ROOM")` shows the count. Every source of the room
  then competes with that one return. When other sources took some of
  the places the room was judged with, the sources it did get have to
  carry the hunter by themselves, or the room is left; `explain` says
  so. `explain("Outposts ROOM")` shows the line "ROOM is a
  Source Keeper room: ...". With today's haulers of 800 capacity and no
  road, three sources about 50 tiles away return about twice their
  cost; at 100 tiles it is under the 1.5 the bot asks for.
- **The hunter** (`KeeperPlan.hunter`, `src/keepers/KeeperPlan.ts`).
  The fight is played for every body the spawn could make, and the
  cheapest is taken that wins with at least 1,000 hits left and can
  fight, mend and walk on within its share of the 300 ticks. For three
  lairs that is a 3,500-energy creep that shoots from 3 tiles and heals
  as it shoots; nothing under 2,900 energy wins alone. Where no single
  creep can be made, a **pair** is tried (`KeeperPlan.pairDuel`): two
  of one body stand side by side 3 tiles off, the keeper shoots the
  weaker one, and both heal that one. At level 6 that is two creeps of
  4 RANGED_ATTACK and 4 HEAL for 2,000 energy each: together 80 damage
  a tick and 96 healed of the 100 the keeper deals, a fight of about
  63 ticks. The one whose name sorts first leads and picks the lair,
  the other keeps beside it; they start on a fresh keeper only when
  both are there with nine tenths of their hits, and one alone waits
  out of every keeper's reach. The Keepers
  process orders one per room, only once Outposts has ordered a miner
  for the room, and directs it: to a live keeper first, otherwise to
  the lair whose keeper comes next. Before a fight it mends until it
  would end the fight with its margin. It leaves the mineral's lair
  alone unless the mineral is dug (below). `explain("Keepers ROOM")` shows each lair's state and the
  number of keepers killed.
- **Miners and haulers** are the Outposts process's, with one rule
  added: a creep bound for a source keeps 5 tiles from the source, the
  lair and the keeper while a keeper lives and from a few ticks before
  one appears (the lair shows the count). A loaded hauler carries its
  load home instead of waiting. Routes go round every lair and its
  source where they can, and wider round a live keeper
  (`KeeperWatch.priced`, used by the walking code).
- **Invaders.** Keepers themselves do not mark the room as unsafe.
  Invader creeps do, and then the crews go home, as from any outpost.
  The game sends two to five small Invader creeps to a keeper room,
  shooters and healers, each boosted half the time. The hunter counts
  their parts at their boosted worth (`KeeperPlan.repels`): if it
  out-shoots their healing and would keep its margin of hits, it stays
  and clears them, healers first, keeping 3 tiles from any that strike
  and out of the keepers' reach; the room is safe again the tick the
  last one falls. Otherwise it goes home with the crews. The choice is
  recorded in `explain("Keepers ROOM")`. For a group too strong for
  one, the process works out how many hunters together would clear it
  (`KeeperPlan.sortie`, at most 3): together they must out-shoot the
  group's healing, and any one of them must stand the whole group
  shooting at it alone. With 30,000 energy in storage it orders the
  missing hunters, keeps them at home until that many are alive, and
  sends them in together. A group beyond three hunters (two boosted
  shooters with a boosted healer, say) is left to die of age. An Invader
  stronghold in the room shuts it: Outposts takes the room off the
  list, the hunters leave at once and none is sent against it, because
  the fight with its defenders is counted without its towers
  (`explain("Keepers ROOM")` says so).

**The rooms in the middle of a sector** (three sources of 4,000, no
keepers, no controller) are scored like any other room. Their sources
get the keeper room's miner sized for staying at the source
(`lairMiner_0`, up to 8 WORK), because the miner for a reserved room (6
WORK) would leave a tenth of the energy in the ground. No hunter is
needed there.

Nothing can be built in such a room but roads and containers. An
extractor cannot be built there; the game puts one on the mineral of a
keeper room, and where one stands the mineral is dug:

- **The mineral** (`src/keepers/LairMineral.ts`, run by the Keepers
  process). Only in a keeper room whose sources are already worked, so
  the hunter is there anyway. It is dug when the spawn can make a
  hunter that keeps one more lair clear, the colony has storage with
  20,000 energy and under 100,000 of that mineral, and one miner would
  bring home at least two loads in its life (`KEEPER_MINERAL_MIN_LOADS`).
  One miner (role `lairDigger`, the home mineral miner's body: up to 20
  WORK, 10 CARRY, 20 MOVE) walks there, fills up, carries the 500 units
  to storage itself and goes again; at 60 tiles that is four loads a
  life. It stands clear of its keeper like the source miners, and steps
  away from any live keeper on its way across the room. The hunter then
  keeps four lairs clear, which takes the larger body (4,400 energy).
  `explain("Keepers ROOM")` shows the mineral, what is left in the
  ground, and why it is not dug when it is not.

## Scouting and what is recorded

Knowing who lives where is the cheapest advantage there is: one MOVE
part costs 50 energy and walks 1,500 tiles in its life, swamp or not.

**Who looks.** One scout per colony, plus anything of ours that happens
to be in a room, plus the observer from level 8.

**Where.** In this order:

1. Rooms the colony has a use for: next door (for remote sources), rooms
   that could be claimed while a new room is wanted, highway rooms once
   deposits are worked. Looked at again after 3,000 ticks.
2. The wide sweep: every room within 5 rooms that can be walked to
   without crossing a zone wall. Looked at again after 20,000 ticks,
   nearest first, so the scout walks a round. It starts at controller
   level 2 and pauses while the colony is under threat.

**No room is off limits for a look.** What changes is how often and by
which way:

| Room | Looked at every | On the way elsewhere |
|---|---|---|
| Free, or reserved | 3,000 ticks (20,000 in the sweep) | walked through |
| Owned by a league member or ally | 6,000 (20,000 in the sweep) | walked through, but a slightly longer way round is preferred |
| Owned by another player, or armed players were met there | 30,000 | only when the way round is 8 rooms longer |
| An agreed room still owned by a player outside the league | 6,000 | as above |
| Source Keeper room | as a free room | only when the way round is 8 rooms longer |
| Behind a zone wall | never by creep; by observer from level 8 | never |

A scout that dies on the way leaves no note. The room is then tried
again only after the same wait, so a room that kills scouts costs 50
energy per wait, not 50 energy per minute. A room a scout cannot get
into is given up after 150 ticks plus 75 per room of distance. With
nothing left to look at, a scout does not stand about in a room
somebody else holds: it walks home.

Looking is all this allows. Which rooms may be claimed or harvested is
decided by the league rules as before, and only scouts cross rooms a
player owns; every other creep still keeps out.

**What is written down per room.** Sources and digging spots, the
mineral, the controller's place, the owner with controller level,
towers, spawns, energy in storage and terminal (in thousands) and the
tick safe mode ends, the reserver, Source Keeper lairs, Invader cores,
power banks, deposits, portals, other players' creeps and working
creeps, and armed hostile creeps.

**What it is used for.** Remote sources, claims, deposits, guards and
safe routes are chosen from these notes. `explain("Intel")` now opens
with every player seen and the rooms they own with levels and towers,
then the latest changes (a room claimed, lost, a new level, safe mode
switched on, a power bank appearing), then the list of rooms.

**Cost.** About 60 notes for a range of 5; at roughly 200 characters
each that is 12 KB of Memory. The colony counts the rooms still to look
at only every 25 ticks, or when a scout needs its next room.

## Founding new colonies

The account may own as many rooms as its Global Control Level. While it
owns fewer, the Expansion process looks for the next one.

**Rooms kept back.** `keepRooms(n)` on the console makes the bot leave
n of the account's rooms unclaimed, for the owner to place himself
(change note 0102). Remote mining is not affected.

**The owner's rules for a claim** (change note 0104). Rooms he names
with `designate("ROOM")` come first: a slot is kept for each until it is
ours, and the bot picks for itself only with what is left. A room with
one source is not claimed while the account owns fewer than 6 rooms. No
room is claimed beside one of our colonies, unless he names it or both
rooms are very strong. In the score, being near counts a little, and
taking a remote mining room from a colony that has few counts a lot.

**Who can found a colony.** A colony with controller level 3, 800
spawn capacity and no serious threat at home: a claimer costs 650. It
was level 4 and 1,300 until change note 0097. Played in the simulator
with a free room next door, the early claim came at tick 700 instead of
13,500, and after 16,000 ticks the two rooms together had upgraded and
built 393,000 energy against 300,000. The price is the parent's own
level 4, about 2,500 ticks later, since its spawn also makes settlers.

**Where it looks.** Every room within 2 rooms of such a colony. Scouts
go that far while a room is wanted. Rooms behind a zone wall (a novice or
respawn area border), and rooms that can only be reached through a
Source Keeper room or another player's room, do not count as in reach.
The choice waits until scouts have seen every room in reach, for at most
3,000 ticks.

**What rules a room out** (`ExpansionPlan.refusal`, one line per rule):
not seen in the last 6,000 ticks; owned or reserved by another player;
another player has worked there in the last 25,000 ticks (creeps with
WORK or CLAIM parts; a scout or a creep passing through does not count);
it touches a room another player owns; no
controller; Source Keeper lairs; an Invader stronghold; no sources;
armed enemies seen; a claim there failed recently.

**How rooms are compared.** 20 points per source. 5 more for touching
the founding colony: help is near, and terminals in rooms that touch
always connect. 4 fewer for each room of distance beyond the first. 6
fewer for each source one of our colonies already harvests there, since
that colony loses it. The highest score wins, the nearer room on a tie.

**What happens then.**

1. The founding colony makes a claimer (CLAIM and MOVE), ahead of its
   remote crews. It walks there and claims the controller. Reserving
   that room stops meanwhile.
2. The room is now a colony of its own with its own processes. Its Build
   process places the first spawn on the most open ground near the
   sources and the controller.
3. The founding colony keeps 3 settlers there, and one miner on each
   source. The settlers are pioneers that belong to the new room: they
   carry what the miners dig, build the spawn and upgrade the
   controller.
4. Once the spawn stands, the new room makes its own creeps. Settlers
   keep coming until it has 550 spawn capacity (stage 2).
5. The founding colony stops harvesting in that room; its containers and
   roads there stay and serve the new colony.

A young colony that comes under attack (threat level 2 or more) gets no
settlers or miners until it has been quiet for 500 ticks: it has no
tower and often no spawn, so they would only be killed. If it has no
spawn, the creeps already there fall back to the nearest colony and
work for it. Meanwhile the empire may choose another room.

One colony is raised at a time. If a claim has not succeeded after 3,000
ticks the room is left alone for as long again. If the game itself
refuses a claim (the account may own no more rooms there), nothing is
tried for 20,000 ticks.

`explain("Expansion")` shows the room being claimed, every room in reach
with its score or the reason it is ruled out, and who is sending
settlers where.

## What gets built first, and who gets the energy

Builders put their energy into one site at a time, in this order: a site
that is at least 90% done (whatever it is), then the spawn, ramparts,
**towers**, extensions, containers, storage and roads. A tower comes
before extensions because a room that may have a tower and has none is
defended by nothing once safe mode ends.

At most 3 extension sites are open at a time. A tower's site does not
count toward that limit: it is placed as soon as the controller level
allows a tower.

While a spawn, tower, extension or storage site is waiting, haulers fill the
container by the controller **last**, after the drop-off container where
builders load. Upgraders then use only what is left over, and no new
upgraders are ordered until the sites are done. This is lifted
when the controller is within 5,000 ticks of losing a level.
`explain("Hauling W24S27")` says when this is in force.

## Storage and the reserve

At controller level 4 the Build process places a storage site on the tile
planned for it since the start, beside the drop-off container. It costs
30,000 energy. While it is being built it counts like a tower or an
extension: builders get energy before upgraders.

Once storage stands:

- It is the drop-off point. Haulers and remote haulers hand energy in
  there, and haulers take from it for the spawn, extensions, towers and
  the upgraders' container. Builders and excess upgraders load there.
- The container it replaced is emptied into use, no longer filled or
  mended, and left to wear out.
- The colony keeps a **reserve of 10,000 energy** in it
  (`STORAGE_RESERVE_ENERGY`). Extra upgrading only spends what is above
  the reserve. One standard upgrader always works.
- **The bottom half of the reserve is not the upgraders'.** While
  storage holds less than half the reserve kept for now
  (`RESERVE_HOLD_SHARE`), haulers fill storage before the upgraders'
  container, and the upgraders alive work on what comes in once it is
  back.
- **What counts against the reserve is what storage holds.** Energy
  in the source containers and in the upgraders' own container is on
  its way, not saved, so it does not call for more upgraders. What
  storage holds over the reserve is spread over 1,500 ticks, an
  upgrader's whole working life (`STORAGE_SPEND_TICKS`), to give WORK parts, and a further standard
  upgrader is ordered only for a whole one's worth; the rest goes to
  small excess upgraders. An upgrader works 1,500 ticks whatever
  becomes of the surplus that called for it, so a passing surplus must
  not order one. Without storage the rule is as before: all unused
  energy counts, spread over 100 ticks, rounded up, because containers
  fill up and overflow.
- The colony is in stage 3, "Developing". Nothing else changes with the
  stage yet.

`explain("Upgrade W24S27")` shows the unused energy and the reserve.

## Links

A link sends energy across the room at once, and loses 3% of it. A
hauler on roads costs about 0.2% of what it carries for every step of
distance (its body, spread over its life, for the trip there and back).
So a link pays from about 15 steps, whatever the amount.

At controller level 5, with storage standing, the Build process:

1. sets aside two free tiles beside storage, one for its link and one
   for the terminal that comes at level 6, so extensions do not take
   them;
2. picks the tile for the controller's link: the one with the most
   standing room around it from which the controller can still be
   upgraded;
3. measures the walk from storage to that tile. At 15 steps or more it
   builds both links. Under that it builds none and says so.

Once both stand, haulers load the link beside storage instead of
carrying to the controller, the Links process sends 400 or more at a
time, and standard upgraders stand around the controller's link and
draw from it. The container by the controller is then left to wear out.

### Links at the sources

A source 15 steps or more from storage gets a link too, on a free tile
touching its miner's tile (the container). Its miner is then built with
two CARRY parts and hands over what it digs; what does not fit still
falls into the container, and haulers fetch that as before. The source's
link sends to the controller's link while that has room, and otherwise
to the link beside storage, which haulers empty into storage.

While storage is under the level kept back in quiet times (the same
line under which haulers stop filling the upgraders' container),
nothing goes to the controller's link: the sources' links send to the
link beside storage and haulers put it in storage. Otherwise the
links fed the controller past an empty storage, and the rule that
keeps a first reserve did not hold in a room with links at its
sources. Seen in a season room: storage at 0, builders empty, one
large upgrader taking the whole surplus. The rule is off while the
controller is close to losing its level (change note 0258).

No hauler is counted for a source whose link is in use. In use means
the link beside storage stands and a miner with CARRY is at the source;
until then the haulers stay (change 0182).

Because other links now send to the controller as well, haulers load the
link beside storage only with what the controller's link has room for.

The game allows 2 links at level 5, 3 at 6, 4 at 7 and 6 at 8. The link
beside storage is always first. The others are built in the order of
what they save: steps from storage times the energy through them each
tick (10 for a source, 15 for the controller).

A hauler's task at the link beside storage names an amount: it loads
only what the controller's link has room for and takes out only what
is beyond that. Without the amounts a large hauler filled the link,
and the rest was carried back out again (change 0080).

A pair of links delivers at most 776 energy once per cooldown, which
is one tick per tile between them. Standard upgraders fed through
links are therefore made only in the number the links can keep
working (two of 15 WORK at 21 tiles). A standard upgrader takes
energy and upgrades in the same tick, so its WORK parts do not stand
still every fourth tick to fetch (change 0084).

**Past what the links can carry** (change 0203). A room with energy to
spare gets more standard upgraders than the links can feed. They stand
at the container by the controller, which is kept and mended for this
until level 8, and haulers fill it from storage. Before, that budget
went to small upgraders that walk for their own energy: at W26S23, with
the links 41 tiles apart, five of them added 5 points a tick between
them. `explain("Upgrade ROOM")` gives both numbers.

`explain("Links W24S27")` shows the plan, or what has been sent.

## Level 6: terminal and the mineral

At controller level 6 the Build process places the terminal on the tile
set aside for it beside storage, and an extractor on the room's mineral.

A terminal costs 100,000 energy and three labs 150,000. While only such
late buildings (terminal, extractor, labs, factory, observer, power
spawn, nuker) are open and storage is under the reserve kept for now,
builders fetch energy only during half of every 200 ticks
(`LATE_SITE_BUILD_SHARE`). In the other half the income reaches storage,
lifts it over the level at which the upgraders' container is filled, and
goes to the upgraders. In that half the container is filled from a lower
storage level than usual (six tenths of it), since that half is theirs.

Our rooms build their terminals one at a time, the one furthest along
first. In the others the builders leave the late buildings alone until
storage is over the reserve, and the room upgrades meanwhile. Labs are
not built until storage and terminal hold 2,000 of some mineral or
compound, or a creep waits for a boost; a lab site nobody has worked on
is taken back. `explain("Build ROOM")` says which of these applies. In
the season the terminal is built without waiting: the score is sold
through it (listed in `docs/seasons/season-12.md`). Not while enemies are in the room.

**A rampart first, then the costly site** (change 0236). For a
terminal, factory, power spawn or nuker the Build process first builds
a rampart on the tile and places the building's site only once that
rampart stands. The reason: a creep of another player stepping on a
bare building site removes it with everything built into it, league
members included, and we lost a terminal site that way. A site under
our rampart cannot be stepped on. The tile is kept while the rampart
is built. A bare site of these kinds with under a tenth built is taken
back and started again under a rampart; one further along is kept.

**Ramparts keep a share beside late buildings** (changes 0239, 0242).
Whenever only late buildings (and roads) are open and the room is
quiet, builders mend and raise ramparts for the last 45% of every 200
ticks (`LATE_SITE_MEND_SHARE`) and take no energy for the building in
that part. The reason: a terminal or three labs keep the builders busy
for days, and meanwhile the ramparts decayed; one room's line lost 74
hits a tick while it built labs. The lines have to reach their height
before the Respawn Area walls fall on January 11. This holds whether
the building waits for storage or not. `explain("Build ROOM")` says
when the builders are on the ramparts.

Two more rules keep the lines rising (change 0243). A builder that
waits throughout, because another room's terminal has the turn and
storage is under the reserve, mends ramparts the whole time and not
only for 45% of it: it had nothing else to do and stood idle 55 ticks
in 100. And a room is kept to one builder for such waiting sites only
while storage is under the reserve. Over it the builders build
whoever's turn it is, so the room gets its usual two and the ramparts
their share of both. One room with 45,000 stored against a reserve of
40,500 had one builder on its labs and its line rose 47 hits a tick
where 87 were needed.

The same holds once nothing is left to build. A room with no sites
gets one builder for mending, but with ramparts under their goal and
storage over the reserve it keeps its usual two: the energy is there
and the line is what it is for. The same room, its labs done, had
59,419 stored, one builder, and its line rose 50 hits a tick where 87
were needed (change note 0259).

When no tile was set aside and every tile beside storage is built on, the
terminal takes the old drop-off tile, which also touches storage. If the
old drop-off container still stands there it is taken down first: with
storage beside it nobody uses it. If even that tile is built on, the
Build process says so once in its decisions.

`Minerals ROOM` then digs the mineral with one miner at a time. The
miner digs until it is full, carries the load to storage itself and goes
back. A mineral gives about one unit per tick over its 50,000-tick
cycle, so a container and a hauler of its own would cost more than they
bring. Digging waits while storage holds under 20,000 energy, while the
room is under attack, and once the colony holds 100,000 of the mineral.
`explain("Minerals ROOM")` says which.

## Nukes on their way

A nuke flies 50,000 ticks before it lands, does 10 million damage on
its landing tile and 5 million within two tiles, and kills every creep
in the room. The Nukes process looks for one every 50 ticks. When one
is on its way it:

- tells the owner once (a game notification) where it lands and when;
- works out, for the spawn, storage, terminal, towers, power spawn,
  nuker, factory and labs in reach, how high the rampart over each must
  be to take all the blasts on that tile, plus 1,000,000: that is what
  is left over the building when a squad follows the nuke in (change
  0192; it was 200,000, which a tier 3 squad shoots away in 40 ticks);
- places a rampart where one is missing, one site at a time;
- has builders raise those ramparts ahead of all other work, the spawn
  and storage first.

A building whose blast is as much as a rampart can hold at the room's
controller level cannot be saved, and `explain("Nukes ROOM")` says so;
where only the extra million does not fit, the rampart is raised as far
as the level allows. Extensions, links and roads are left to be
rebuilt: a rampart of 5 million costs 50,000 energy, more than they do.
`explain("Nukes ROOM")` counts them and names the room the creeps will
wait in, and `explain("Defense ROOM")` points there while a nuke is on
its way.

After the landing the lost buildings come back in the usual build
order. A link or terminal that already touched storage keeps its tile in
the plan, also in a base the bot did not lay out itself (change 0193).

**The last ticks.** 300 ticks before the first landing (earlier for a
slow creep: a room's width at its own pace, 750 ticks for an upgrader
with one MOVE part, change 0194) every creep of
the colony walks to a room next door (one nobody else owns, when there
is one) and waits there; creeps already outside do not go back in. The
spawn starts nothing new from 450 ticks before. Five ticks after the
landing they go back to work by themselves. The 300 ticks are for the
heavy creeps with one MOVE part, which take up to 15 ticks a tile
(the larger upgraders of note 0086 carry two MOVE and are no slower).

## Level 6: labs and boosts

Labs stand in one 4 by 4 block near storage, set aside when storage is
built. `Labs ROOM` chooses a boost compound the room can make from its
minerals and has the labs make it; the keeper loads the two feeder labs
and empties the rest. Other code asks `LabBoosts` to boost a creep: a
lab is set aside, stocked and the creep walks to it; a request that
cannot be met within 300 ticks is given up, so a boost never holds the
labs back for longer. A squad can tell the labs its whole need ahead
(`LabBoosts.prepare`): every compound is then loaded, with the labs'
energy, before the first creep comes, and held for at most 1,500 ticks
(change note 0214). While boosts wait the keeper is ordered at spawn
priority 47 instead of 35 (94 for defenders under attack), and every
compound gets a first load before any lab is topped up (note 0217). Under attack the room's own defenders are boosted
with what it holds (change note 0054). Other rooms of ours
send what this room does not dig (next section), and what none of them digs is bought within the market's limits (see "What it buys"). Details and limits:
change note 0051.

**Ready before the fight.** While the room is on alert (an enemy is
about, or we are at war with a player), the labs keep the room's
strongest fighting compounds loaded before any defender asks: close
combat first, then ranged, 600 of each (enough for 20 parts), in at most
two labs. One output lab is always left to make compounds, and the
feeder labs are never used for this. When the alert ends the keeper
carries the compounds back. `explain("Labs ROOM")` names what is kept
loaded.

## Sharing between our rooms

Once two of our rooms have a terminal, `Share` sends base minerals to
the room whose labs are short of them and energy to a room that has
run dry, from the room that can best spare it. Boost compounds are
shared too: every room with a lab is brought to 1,500 of each (enough
for one 50-part creep) from a room holding more than 3,000, and a room
under attack is served first, up to 3,000, by rooms that then keep
1,500 themselves. The sending room's
keeper brings the goods to its terminal. Nothing is bought, sold or
sent to other players. Details: change note 0052.

A room at level 8 can put only 15 energy a tick into its controller.
When it holds over 300,000 energy it sends 20,000 at a time to a room
of ours below level 8 that holds under 300,000 and is not under
attack, the lowest level first (change 0069).

A factory that a power creep has given a level needs parts its own
room may not make: bars of other minerals and the goods of lower
levels. Share stocks it for five batches of each from a room that
holds the part and has no use for it at its own factory's level
(change 0076).

## Level 7: the factory, the keeper and selling

At controller level 7 the factory is placed on another tile touching
storage, so storage, terminal and factory stand side by side.
`Trade ROOM` runs all three:

- **What the factory makes.** Only the first goods of each chain: alloy,
  wire, cell and condensate. Each needs a bar pressed from a mineral
  and the resource of a highway deposit (metal, silicon, biomass, mist).
  A bar is pressed only when one of those goods is waiting on it, so
  the mineral stock is never turned into bars for nothing.
- **Bars, batteries and higher goods.** A mineral the room holds more
  than 60,000 of is pressed into bars (a fifth of the space), and
  already above 20,000 when bars sell for a tenth more than the mineral
  in them. Bars are opened again when labs hold under 1,000 of the
  mineral. Energy above 600,000 in storage goes into batteries, which
  are opened again under 50,000. A factory that a power creep has
  given a level makes the goods of that level while the power creep
  keeps it running, and whatever those are waiting for. What no
  factory of ours takes further is sold.
- **The keeper.** One small carrier (2 CARRY per MOVE) moves things
  between the three: finished goods to the terminal, what the factory
  needs for five batches, and energy into the terminal (10,000, taken
  only from what storage holds above 30,000). It is ordered only while
  there is something to move.
- **Selling.** See "The market" below.

`explain("Trade ROOM")` lists what is being made, the keeper's moves in
order, and the last sale or why none was made.

## Levels 7 and 8: more spawns, power spawn, nuker, capped upgrading

- **Spawns.** Level 7 allows a second spawn and level 8 a third. Each is
  placed one at a time on the free tile of the base nearest storage.
  The spawn process already gives every free spawn the next wish.
- **Power spawn.** At level 8, near storage, once storage holds 100,000
  energy. The keeper loads it with power (when it holds under 20) and
  energy (when under 2,500) while storage holds 100,000. Processing the
  power is the Power process's job.
- **Safe modes.** A room keeps 3 safe modes in stock. While it has
  fewer, the labs make ghodium first and the keeper carries 1,000 of it
  to the controller, which makes one more. This comes before the nuker
  and is paused while enemies are in the room (change 0069).
- **Nuker.** After the power spawn, also only from 100,000 in storage.
  The keeper fills it with ghodium the room holds above 1,000 and with
  energy storage holds above 150,000. It is kept loaded as a deterrent.
  Nothing in the economy code fires it; that takes `nuke("ROOM",
  "launch")` typed by you.
- **Ramparts.** Terminal, factory, power spawn and nuker get a rampart
  over them, after the spawns, towers and storage.
- **Boosted upgraders.** A new standard upgrader walks past the labs
  first when the room holds 30 of a compound for each of its WORK
  parts: GH (1.5 times the progress for the same energy), GH2O (1.8),
  and at level 8 XGH2O (2). At level 8 that is the only way past the
  game's 15 a tick. The labs make these three after the fighting
  compounds. This runs from level 6, wherever labs stand.
  At the end of its life a boosted upgrader walks back to the labs and
  has the boost taken off, which returns half the compound as a pile;
  the keeper carries it to storage (change 0075).
- **Upgrading at level 8.** The game takes at most 15 energy a tick
  from a room at level 8. So one standard upgrader (15 WORK) is kept
  and no excess upgraders are made. It still raises the account level.
  While the room holds less than its reserve no new upgrader is made:
  at level 8 upgrading is a use for spare energy, not a need
  (change 0087).
  Energy beyond that goes to walls, nuker, power, other rooms and the
  market.

## The market

From level 6 the terminal trades with other players. `market()` in the
console shows the limits and totals; `explain("Trade ROOM")` shows what
each room is doing about each thing it sells or wants.

- **The usual price.** For each resource the bot reads the game's
  14-day price history and takes the middle one of the daily averages.
  One day of odd trades does not move it. With fewer than 5 days or
  under 1,000 units traded there is no usual price, and then nothing is
  bought and only finished goods are sold.
- **What is for sale.** Finished goods entirely, bars above 2,000, a
  base mineral above 20,000 in the room, 5,000 of a kind at a time.
  Boost compounds, power, ghodium and energy are never sold.
- **How it sells.** It places its own sell order just under the
  cheapest sell order of another player (of at least 500 units), never
  under the usual price and at most 30% over it (change 0254; it was
  15%, and our orders stood at that cap, 4% under the cheapest other
  seller, and sold at once), and lowers it by 5% of the usual price
  every 5,000 ticks unsold, never under 85% (change 0247). A standing
  order is lowered for that reason only, never because the other
  sellers in sight changed; with no seller of 500 units in sight a new
  order stands under the cheapest of any size (change 0255). A buy order is taken at once only when it pays, after
  the energy the send costs, at least what our own order would bring
  after the fee. The reason: the usual price is what was paid lately,
  buyers' prices included, and lies under what sellers ask. Our first
  hydrogen stood at 395.658 and sold within a few hundred ticks while
  the cheapest other seller asked 433.423 and the best buyer paid
  392.344. The cap keeps one absurd offer from setting our price. With
  no other seller in sight the old rule holds: the usual price, and a
  buyer at 85% of it or better is taken.
  The game charges 5% of an order's value; one order's fee uses at
  most a fifth of our credits. With no credits at all it takes a buy
  order at half the usual price or better, to get started, and stops
  doing so once 10,000 credits are earned.
- **What it buys.** Only base minerals a room's labs hold less than
  1,000 of, which the room does not dig and no other room of ours can
  send. Only from sell orders at 115% of the usual price or less, and
  only where the send costs at most 1 energy a unit. The energy is not
  added to the price: energy trades at about 160 credits, so counting
  it made a mineral at 28 from a seller a dozen rooms away look like
  86, and nothing was ever bought (change note 0256). Among the
  sellers that pass, the cheapest with the energy counted at its
  market price wins. Never with credits at or under the
  reserve of 10,000, and one purchase uses at most a fifth of the
  credits above it. Not while the room is under attack. A mineral is
  bought only when the labs can use it now: some reaction takes it
  together with another base mineral, or with a compound the room
  holds 100 of. In practice this holds back catalyst, the dearest one,
  which only goes into the last step (change note 0257).
  `market("buy off")` stops all buying; `market("reserve", N)` sets
  the reserve.
- **Ops.** A room where a power creep works buys ops (what its powers
  cost) under 1,000 in the room, up to 2,000, within the same limits.
- It places no buy orders and makes no trades for resale.

## Deposits in the highway rooms

From controller level 6, `Deposits ROOM` works the deposits (metal,
silicon, biomass, mist) that appear in the highway rooms within 3 rooms
of the colony. Scouts keep those rooms looked at. One harvester at a
time walks to the freshest deposit, digs until it is full and carries
the load home to storage, where the factory uses it.

A deposit is left alone when each dig already waits more than 80 ticks
(every dig makes the next wait longer), when it will disappear before a
trip could pay, when armed enemies were seen in its room, and always
when a keeper lair stands in that room. `explain("Deposits ROOM")` lists
every deposit known and what was decided about it.

## Power: banks and the power spawn

Power is the resource behind power creeps. It comes from power banks,
which appear in the highway rooms, and it only counts once a power spawn
has processed it.

**Banks.** From controller level 8, `Bank ROOM` looks at the power banks
the scouts and the observer have noted in the highway rooms within 3
rooms. A bank holds 500 to 5,000 power behind 2,000,000 hits, hits back
with half of every blow it takes, and decays 5,000 ticks after it
appears. The bot works out what breaking each one takes:

- **The pair.** An attacker (20 ATTACK, 20 MOVE at level 8) with a healer
  (25 HEAL, 25 MOVE). The attacker carries only as much ATTACK as its
  healer can heal away, so the pair can hit for its whole life. One pair
  does 600 damage a tick, so a bank takes about three pairs' lives.
- **How many at once.** The fewest pairs hitting together (at most 3, and
  no more than the free tiles beside the bank) that still break it 200
  ticks before it decays. A fresh bank needs one pair at a time; a bank
  found late needs two or three, or is left.
- **Carriers.** One 25 CARRY carrier for each 1,250 power. They are
  ordered when the time left to break the bank equals their way there.
- **The price.** All those creeps, in energy, divided by the power. A
  bank is broken when that is at most 15 energy for each power (about
  2,700 power or more next door). Power sells for roughly 19 times the
  price of energy (shard1, December 2026), so this is far on the safe
  side.

**Rivals nearby.** Each room of another player at level 7 or more within
2 rooms of the bank, league rooms included, lowers the price the bot
will pay by a fifth (15, then 12, then 10 energy for each power), since
their crew may get there first and the trip be wasted. A bank within 3
rooms of a room owned by a player who has attacked us is left alone.

A bank is left alone when another player's fighters or healers stand at
it, league partner or stranger: the bot never races or fights for a bank.
If such a crew arrives before ours has reached the bank, ours is called
off. It is also left when its room is on the no-go list, when armed
enemies were seen there, when another of our rooms already works it,
while storage holds under 200,000 energy, while the room is under
attack, and while the room already holds 12,000 power.

While the room is ready for a bank, it asks the observer to look at each
highway room in reach every 400 ticks, so a bank is found early, when
one pair at a time is enough. No crew is sent on a note older than 50
ticks while an observer can look again first, and a bank being worked is
looked at every 25 ticks until our crew stands there. Without an
observer the scouts' notes are used as they are. When two of our rooms
could work the same bank, the nearer one takes it.

At the bank the healer spawns first and the attacker follows. The
attacker strikes only with its healer within 3 tiles and at least 60% of
its hits. Replacements are ordered early enough to arrive as the old
pair dies, and not at all once the living pairs can finish. When the
bank is within three blows of breaking and the carriers are not yet
beside it, the attackers hold the last blows, unless the bank or the
attacker is about to run out of time. The power falls into a ruin that
lasts 10 ticks and then onto the ground; carriers take it from either,
walk home and put it into storage. Fighters are removed when the bank
breaks, carriers when they have unloaded. `explain("Bank ROOM")` shows
every bank known, the price worked out for it, and why it was or was not
taken.

**The power spawn.** `Power ROOM` runs it: each tick one power and 50
energy become one point of account power level. The keeper loads the
power spawn (see the factory section). Processing stops while storage
holds under 150,000 energy, the room is under attack, or the CPU bucket
is under 2,000, because 5,000 power costs 250,000 energy to process and
it is the first thing the colony can do without. `explain("Power ROOM")` shows the
account power level and how far the next one is.

## Power creeps (operators)

An account power level (1,000 power processed for the first, 4,000 in
all for the second, 9,000 for the third: 1,000 times the level squared)
pays for one power creep, or one level of one. A power creep does not
die of an attack for good and needs no energy: it lives 5,000 ticks,
renews itself at the power spawn, and uses powers on its room. The only
kind is the operator.

**What the bot never does on its own.** Creating a power creep and
choosing a power spend an account power level. A choice can only be
taken back by deleting the whole creep, which takes 24 hours. So the bot
works out the next step and you type it:

```
power()                              where the account stands, each operator, the next step
powerDo("create Operator1")          create a power creep (spends one level)
powerDo("upgrade Operator1 GENERATE_OPS")   give it a power (spends one level)
powerRoom("W29S22")                  let operators work in that room
unpowerRoom("W29S22")                keep them out again
powerOrder()                         the whole order of powers, with reasons
powerFactory("W29S22")               let an operator give that room's factory a level (kept for good)
```

`powerRoom` is a step of yours as well, because the first operator in a
room switches power on at its controller. That cannot be switched off,
and it lets other players' power creeps use their powers in that room
too. Without it an operator stays out of the world.

**The order of powers** (`UPGRADE_ORDER` in `src/power/OperatorPlan.ts`)
is for an empire that wants a strong economy and a strong defence and
attacks nobody. Ops come first, because every other power is paid in
ops: one use of GENERATE_OPS at level 1 makes 1 op every 50 ticks, while
speeding a spawn costs 100.

| Levels | Powers taken | Why |
|---|---|---|
| 1 to 3 | GENERATE_OPS, OPERATE_EXTENSION, GENERATE_OPS | Ops, and the cheapest help there is: 2 ops fill a fifth of all extensions from storage |
| 4 to 7 | OPERATE_TOWER, OPERATE_SPAWN, OPERATE_EXTENSION, FORTIFY | The defence: towers 10% harder, faster spawning, a rampart that takes no damage |
| 8 to 11 | GENERATE_OPS, OPERATE_EXTENSION, OPERATE_LAB, OPERATE_FACTORY | Enough ops to run the costly powers; more compound from the labs; a level for the factory |
| 12 to 16 | REGEN_SOURCE four times, OPERATE_TOWER | More energy from every source for no ops (opens at creep level 10) |
| 17 to 25 | The same powers raised, and OPERATE_STORAGE | |

No power that attacks another player (the DISRUPT ones) is in the order.
The first operator is raised to level 8 before `power()` suggests a
second one for another room with a power spawn.

**At work** (`Operators`, `src/processes/empire/OperatorProcess.ts`). An
operator is spawned at its home room's power spawn, renews its life
there below 600 ticks, switches power on, and then each tick uses at
most one power:

1. GENERATE_OPS whenever it is ready.
2. Under attack, everything goes to the defence: FORTIFY on the weakest
   rampart with an attacker in reach, OPERATE_TOWER on each tower,
   OPERATE_SPAWN on a busy spawn, OPERATE_EXTENSION when spawn energy is
   under half.
3. In peace 100 ops are kept back for the next attack. With the rest:
   REGEN_SOURCE on each source, OPERATE_EXTENSION when spawn energy is
   under half, OPERATE_SPAWN when three or more creeps wait to be made,
   OPERATE_STORAGE when storage is 95% full, OPERATE_LAB on a lab that
   is reacting, OPERATE_FACTORY as described below, OPERATE_POWER on a
   loaded power spawn when ops are plentiful.

**The factory's level.** OPERATE_FACTORY gives a factory a level the
first time it is used on it, and the factory keeps that level for good:
it can then make the goods of that level (switch, tube, phlegm,
concentrate and composite at level 1) and the plain ones, and no other
level. So this too waits for your word: `powerFactory("ROOM")`. After
that the operator keeps the effect on (100 ops per 1,000 ticks) while
the room holds at least 100 wire, cell, alloy or condensate, the goods a
level 1 good is made from. The power is taken once only. `powerDo`
refuses to raise it while a factory of ours has the lower level, unless
you add the word force.

Under attack an operator keeps 4 tiles from armed enemies: it steps
back toward storage and uses only what it can reach from there, because
an operator that dies cannot be spawned again for 8 hours.

Spare ops go into storage and are fetched back when it runs low.
`explain("Operators")` says what each operator is doing.

## Pixels

When the CPU bucket is full (10,000) the bot turns it into a pixel,
which belongs to you. Nothing in the bot uses or counts on pixels.

Making one empties the bucket, so it is only done when that cannot
matter: average CPU under 40% of the limit, no recent tick over 80%, no
colony under threat, no process skipped or crashed, and at least 100
ticks since new code was loaded. `pixels()` in the console says how
many were made and, if none is being made, why.

## Roads

From stage 2 the Build process lays roads in the colony's own room, once
every container, extension and tower the controller level allows is
standing. Until then energy goes to those first.

Roads follow the paths creeps walk most, in this order: from the drop-off
point (or the spawn, before one is planned) to the spawn, to each source,
and to the controller. Roads toward remote sources are decided
separately, on what they do to each source's return (see "Harvesting
other rooms"). They
grow outward from the centre, so a half-built road is already used. At
most 3 road sites are open at a time (`ROAD_SITES_MAX`). Tiles that hold
or are planned for another structure are skipped.

Roads wear out. Builders and towers mend a road when it falls under half
its health (`REPAIR_BELOW`), and a builder is kept for that even when
nothing else is left to build. `explain("Build <room>")` says how many
road tiles are still to come, or why roads are waiting. The choice of
tiles is in `src/layout/RoadPlan.ts`; the routes are in `BuildProcess`.

## How other players are treated

Every rule is one small function in `src/conduct/Rules.ts`. The records
are kept by `src/conduct/Conduct.ts`, and every part of the bot that could
harm someone asks it first.

**Stances.** Everyone starts **Neutral**. A player is **Hostile** only
because of something they did, and only for a time. A player is
**Cooperative** when you name them (`ally("name")`) or after their creeps
have spent 2,000 ticks in your rooms without a hostile act, counting only
time in which none of their creeps there carried weapons.

**What counts as a hostile act.**

- Attacking your creeps, your structures or your controller. The automatic
  hit-back the game logs when your own creep strikes first does not count.
- Staging, by a Neutral player: two or more combat creeps, with two or more
  combat roles between them (attack, ranged attack, healing), each staying
  within 3 tiles of one spot in your room for 25 ticks. A group walking
  through never counts, and neither does anything a Cooperative player's
  creeps do short of attacking, with the one limit below.
- A large force, by a Neutral player, close to your base (your rule of
  December 27). Counted are the fighting parts of their creeps in the
  room: ATTACK, RANGED_ATTACK, HEAL, and WORK on creeps that carry
  nothing, boosted parts for what they do. With 20 or more such parts
  and towers that could not hold the force alone, or with 60 or more
  whatever the towers, the player is hostile as soon as one of those
  creeps is within 10 tiles of a rampart, spawn, tower, storage or
  terminal of yours. At the room's edge the force is only watched. A
  lone small raider, league members and Cooperative players are not
  touched by this.
- A player who was ever hostile keeps a lasting mark that does not fade
  with the hostility. Whatever their standing later, Cooperative included,
  they may keep at most 10 offensive parts (attack and ranged attack, all
  their waiting creeps together) waiting in your room. More counts as
  staging. `forgive("name")` removes the mark.

Being present is otherwise never an act, whatever the creep carries.

**How long hostility lasts.** Each act adds weight to the player's record
and time wears it away. One attack on a creep lasts 6,000 ticks, which is
always three times the 2,000 ticks cooperation takes to earn. Harming a
building lasts twice as long, attacking the controller three times as
long. Repeated acts add up, to at most five ordinary acts' worth. A
Cooperative player who commits a hostile act is Hostile at once and has to
earn cooperation again from zero.

**What the bot does.**

| | Neutral | Cooperative | Hostile |
|---|---|---|---|
| Their creeps in your rooms | Left alone | Left alone | Attacked |
| Their armed creeps in your rooms | Left alone; you are emailed once | Left alone | Attacked |
| Anywhere outside your rooms | Left alone | Left alone | Left alone |

Invaders and Source Keepers are always fought. You are emailed when a
player turns Hostile or Cooperative.

**Not active yet**, because they need parts of the bot that do not exist:
gifts to Cooperative players (needs a terminal), territory beyond owned
rooms and rules for shared harvesting rooms (need outposts), hostile acts
inferred from an unexplained death (needs creeps working outside owned
rooms), claims and nukes (need expansion and intel).

## How a room defends itself

Defense rates the threat each tick: 0 nobody it may attack, 1 visitors
that cannot do damage, 2 attackers the towers out-damage, 3 attackers the
towers cannot hold (or no tower). `explain("Defense W24S27")` shows it.

- **Towers** all shoot the same attacker: the one they hurt most after its
  healing. They never fire a shot that would be healed in full, and never
  at a creep within 2 tiles of the room's edge that can be healed,
  unless the shot kills it. An enemy that steps in and out of the room
  is trying to empty the towers; this refuses it. "Can be healed" means
  it has HEAL parts, a creep with HEAL parts is in the room, or it was
  seen to come back with more hit points than it left with. Any other
  is shot at the edge like anywhere else. The towers finish what they
  started: while the enemy they shot last tick still takes damage
  after its healing they stay on it, even when another now takes more. Damage from your defenders counts toward the
  sum, and under safe mode enemies cannot heal, so then every shot counts.
  With nobody to shoot they heal your creeps, then repair.
- **Workers step away** from an attacker that can hurt creeps when it comes
  within 5 tiles, and go back to work when it is 8 or more away.
- **Workers stay under the towers' healing** (change 0252). An enemy
  the towers cannot kill that stands by the storage would keep every
  hauler and builder 5 tiles off: the spawn, the towers and the masons
  then get nothing beside a full storage, and nobody mends the rampart
  being broken. So while the towers have nothing to shoot, a worker
  stays at its work where their healing at least matches what the
  armed enemies near it can deal (RANGED times 10 with boosts for any
  within 6 tiles, ATTACK times 30 within 3). Under half its hits it
  steps away as before. For the same reason a tower with nothing to
  shoot heals down to 200 energy during a fight, not 500: towers that
  had mended a rampart down to exactly 500 healed nobody and were
  never filled again. Defense says "N workers stay at work beside an
  armed enemy".
- **Inside the base the wall-breaker comes first** (change 0252). A
  fighter at the building under attack goes to the enemy with WORK
  parts there even when a healer stands in its reach, and strikes it
  before any other.
- **Defenders** are ordered at threat level 3, up to 3 of them, built
  at once from whatever energy the room has. Where the room has ramparts
  each stands on the free rampart nearest the enemy and strikes whoever
  comes next to it, wall-breakers first, so it cannot be picked off from
  a distance and the towers join in on its target. Without ramparts they
  go for the nearest enemy. They attack what Conduct allows, in that room
  only.
- **Close fighters share one enemy** (change 0251). Each choosing the
  enemy nearest to itself put one defender on each attacker, and damage
  spread like that is healed away. So they take one together: the
  enemy the towers are killing if there is one, else the wall-breaker
  with the most free ramparts right beside it (two at least), kept
  while it still has two. They fill the ramparts beside it first and
  strike it first. With no such enemy each takes its nearest, as
  before. At most 4 close fighters are made for each spawn, so 3 or 4
  on one attacker is the ceiling at one spawn.
- **A force that waits over the border still counts.** Creeps the bot may
  fire on that left over the room's edge are counted as present for 300
  ticks, and so is what a hostile player was last seen keeping in a room
  next door. One that died is forgotten at once: its tombstone lies in
  the room, its life had run out, or the towers' last volley was more
  than it had left. Its threat level is rated from its healing against the
  towers at their weakest. While it counts, the colony is under siege:
  defenders are ordered and the upgraders get no energy (unless the
  controller is close to losing a level).
- **At war.** A player who attacked a room you own within 50,000 ticks
  puts the colonies on a war footing, even after their hostility has
  faded and the bot would no longer fire first. The order is: ramparts
  to their usual goal, before other building; then 15,000 energy in
  storage; then ramparts on to 3 times the usual goal, from what storage
  holds above that stock (starting at 15,000 and pausing when it has
  sunk to 12,000); and only then upgrading, which starts when storage
  holds 30,000 and stops again at 15,000. While the room's safe mode
  runs or cools down, those two lines are 60,000 and 40,000. Four builders work
  on the walls instead of two, and towers are kept full.
  Where the towers did not hold before (safe mode was needed) and the
  ramparts are still below the war goal, 2 defenders stand ready; they
  are made just before safe mode runs out (the time to make them plus
  100 ticks), not earlier, so their lives are not spent under its
  protection. While safe mode runs or cools down, a garrison of at
  least 2 close-combat and 2 ranged defenders stands even behind
  finished ramparts, sized against the strongest force seen this war.
  With no enemy in the room and storage under 2,000, no further
  defenders are made: the tower and the stock come first.
- **Walls before the area opens.** In peace the ramparts also go to 3
  times the usual goal once the room is open to every player, or will
  be within 21 days (a novice or respawn area's walls come down on a
  date the game's map gives), and storage holds 40,000 energy; it goes
  on down to 25,000. One builder does it, two while nothing else is
  left to build and storage is over the reserve, and nothing else
  waits for it.
  Against a boosted squad only wall hits buy time. `explain("Walls
  ROOM")` says when the higher goal is in force.
- **Thicker ramparts at levels 4 to 6.** The usual goal is 175,000,
  525,000 and 1,750,000 hits a rampart at levels 4, 5 and 6 (it was
  100,000, 300,000 and 1,000,000). A rampart is raised again once it
  is under 95% of its goal (it was 80%, so a line stood at four fifths
  of what was meant). Why: rooms of those levels have two or three
  towers and no boosts, so time at the wall is what they have. Four
  designs were tested in the Sim Lab on three level 5 rooms against a
  squad of three wreckers, five healers and a ranged creep, with no
  safe mode. Ticks until the squad was inside: today's line 73, 61 and
  136; a checkerboard of walls for the same energy 141, 119 and 138;
  the same line made thicker 210, 165 and 243; notches in front of the
  line 264, 223 and 155. Thicker is the only one that won in every
  room, and it needs no new layout.
- **Nubs and notches in front of the line.** From level 5, once the
  line is whole and its weakest rampart holds four fifths of the goal,
  two of every three tiles right in front of the line get a rampart of
  their own (a nub); the third is left open (a notch). Why: whoever
  breaks the line has to stand in a notch or break a nub first. A
  notch touches three tiles of the line, so three defenders strike the
  one wrecker in it, and each rampart of the line can be reached by
  one wrecker where three stood side by side before. In the test above
  notches won in two rooms and lost in the third. There the squad came
  in by an exit one step from the line, where the game lets nothing be
  built, and the line had been thinned to pay for the nubs. So nubs
  never take energy from the line: they come after it. A stretch of
  front shorter than three tiles gets none (it is a passage), nor does
  a stretch whose nubs would shut a way through the room that the line
  leaves open, since other players cannot cross our ramparts. The
  schedule below begins again when ramparts are added, so nubs are not
  all owed at once. `explain("Walls ROOM")` says how many are planned,
  how many stand and what the rest wait for.
- **The line rises on a schedule.** In a room that is open to every
  player, or opens on a date within 21 days, a line under its goal
  gets a schedule: a straight line from what it holds to the goal,
  reached when four fifths of the time until the opening has passed
  (150,000 ticks in a room already open). While the line is behind
  that and nothing is left to build, a builder may fetch from storage
  down to half the level under which upgrading waits, where workers
  otherwise leave storage alone under half the reserve. Why: the line
  was raised only from what builders found in the source containers.
  Seen live nine days before the area opened: four level 6 rooms with
  11,000 to 55,000 stored, lines at 400,000 to 630,000 a rampart and
  rising 80 to 160 hits a tick. The shortfall is about 4 energy a tick
  in each room, taken from upgrading. `explain("Build ROOM")` shows
  what the line holds against what is due. While a line
  is behind, and for a builder's life after, the room keeps two
  builders, and late buildings (labs, a terminal) wait: the builders
  mend the whole time. Why: one builder of five WORK parts raises 150
  to 300 hits a tick with its walks, which is what the schedule asks,
  so a line once behind never caught up; and a room 503,000 hits
  behind put more energy into a lab than into its ramparts.
- **A lookout stands next door at war.** A creep of one MOVE part waits
  just inside each neighbouring room the enemy has reserved, works in or
  kept fighting creeps in (never a room they own). It is ordered ahead
  of defenders, notes what it sees every tick, steps back over the
  border from armed creeps and is replaced when lost.
- **Defenders come in two kinds** and never leave cover. Close-combat
  defenders stand on the rampart beside a wall-breaker and strike it.
  Ranged defenders (one MOVE per RANGED_ATTACK, so they can step back
  from a close fighter) stand on a rampart within 3 tiles, or behind the
  line when nothing in the room can hurt them. Each tick one enemy is
  the mark: the one that towers and all defenders in reach hurt by more
  than its healing, and that dies soonest. Everyone in reach and the
  towers fire on it. The mix is
  worked out from the force sighted: close combat against creeps that
  must come to the wall, one in three ranged when the force has healers
  or ranged creeps, all ranged when nothing has to come close. They walk
  only on tiles behind the rampart line. If everything together cannot
  beat the enemy's healing, they hold their ramparts and do not shoot
  for nothing.
- **A fallen rampart is a gap, and gaps are held.** Against a force
  that cannot hurt creeps, a fighter or a 50-energy plug of one MOVE
  part stands in each gap. A creep never leaves a gap while an enemy
  stands next to it; a fighter and a plug change over only by trading
  tiles with each other in one tick. Enemies that get behind the line
  are attacked by every fighter together, one target at a time. In a
  lull the fallen ramparts are rebuilt before standing ones are raised,
  loose energy is collected, and below 2,000 in storage builders leave
  the stock to the tower. During the fight haulers and builders leave
  energy near the enemy or the wall lying.
- **Defenders as large as the room can make, and more when the enemy
  heals through them.** A close-combat or ranged defender takes the
  whole body the spawn's energy allows: up to 25 ATTACK or 25
  RANGED_ATTACK with as many MOVE (10 of each until change 0186). The
  battle model below asks for up to 4. While that number stands, the
  enemy is within reach and nothing has been hurt by more than its
  healing for 100 ticks, one more ranged defender is ordered, and so
  on up to 4 for each spawn of the room. `explain("Defense ROOM")`
  says so.
- **Mending the wall under fire.** With an armed enemy in the room,
  builders mend the rampart it is breaking: the lowest of those within
  3 tiles of an armed enemy, not the lowest in the room. Behind a
  closed rampart line a worker steps away only from what shoots, and
  only within its 3 tiles. Each builder gets a tile of its own behind
  the line, within 3 of the rampart and more than 3 from every armed
  enemy, and mends from there only (change 0188). One WORK part mends
  100 a tick for 1 energy; against a squad that out-heals everything
  we have, this is what holds the room (change 0187). Towers with
  nothing worth a shot heal our hurt creeps during a fight too, from
  energy above 500. With more than 15,000 in storage two more things
  happen while an armed enemy is breaking a rampart (change 0189): 3
  masons are made, builders of up to 16 WORK (a builder has 5), and
  they get the safe tiles ahead of smaller builders; and towers with
  nothing to shoot and nobody to heal mend that rampart, 200 to 800 for
  10 energy. So that this does not starve the spawns, a tower under
  threat is served first only while it is under its fighting reserve of
  500; above that the spawn and extensions come first, and a besieged
  room with stock keeps two more haulers (change 0190), but only once
  the attack has lasted 50 ticks without a break
  (`HAULER_SIEGE_AFTER_TICKS`, change 0242). The reason: one passing
  Invader, dead in a dozen ticks, had a room order a 2,250-energy
  hauler it did not need. Masons are
  asked for only while an armed enemy stands within 3 tiles of a
  rampart, and with an armed enemy in the room they mend nothing else
  (change 0191). They are ordered only once the enemy has stood there
  for 30 ticks in a row (`MASONS_AFTER_TICKS`, change 0246): towers
  kill a lone raider in 11 to 29 ticks, a mason takes about a hundred
  to make, and one was ordered on the last tick a wrecker was alive.
- **The fight is played ahead before defenders are made.** A small
  battle model (`src/combat/BattleSim.ts`) plays both sides tick by tick
  by the game's rules: all orders given on the same state, damage and
  healing landing together, a creep moving, shooting and healing in one
  tick, ramparts shielding who stands on them, towers weaker with
  distance. Each side is played by a playbook (`src/combat/Playbooks.ts`):
  ours picks one target for towers and creeps together; the enemy's
  walks up in formation, breaks the weakest rampart and heals its most
  hurt creep. Creeps that only shoot and heal come two deep, as a
  squad stands, so each is healed by three others (change 0187). `DefencePlan` tries 0, 1, 2 ... defenders in every mix of
  close-combat and ranged and takes the smallest force that kills the
  attackers before a rampart falls, with towers counted at three
  quarters as a margin. If nothing wins it takes the mix that costs the
  enemy most, and if nothing would even kill one creep it makes none and
  leaves the energy for the walls. `explain("Defense ROOM")` shows the
  result as "Fight played ahead".
- **Safe mode** goes on in four cases, always with attackers that can
  do damage: a spawn, tower or storage is under half health; the towers
  cannot hold and an attacker is within 4 tiles of one of those; the
  towers cannot hold, the defenders that would kill the force in the
  battle model do not exist or are not made yet, and a rampart of the
  line would fall within 15 ticks
  at the rate it is losing hits (so the wall is still there to repair
  when safe mode ends); or an
  enemy CLAIM creep comes within 6 tiles of the controller (one that
  reaches it blocks safe mode). Waiting for half health alone is too
  late: 36 WORK parts take down a spawn in 3 ticks.
- The controller is signed with a one-line statement of these rules.

### Sources inside the ramparts

On hold: which designs are to be tested in the simulator first is in
[rampart-designs-to-test.md](rampart-designs-to-test.md).

So that a besieged room goes on harvesting, the rampart line takes the
room's sources in where that is cheap enough. There is one line: the
shortest that shuts the base, each miner's tile and its road home off
from every exit. What counts is the wall in the end. A stretch that the
wider line makes needless is given up, so the count often does not grow
at all: in W29S22 the line round the base alone and the line round base
and both sources are both 23 tiles.

Walled in is not out of range: ranged attacks carry 3 tiles over rock
and ramparts. How far miners and haulers are shielded from that is one
setting, `SOURCE_LINE_SHIELD`:

- `miner` (the owner's choice): a rampart over each miner that stands
  within range of ground an enemy can reach. A creep on a rampart cannot
  be hurt until the rampart is gone. Haulers can be fired on where the
  road runs within 3 tiles of the outside.
- `range`: the line is drawn wide enough that no enemy comes within 3
  tiles of a miner or its road (31 tiles in W29S22), or the road tiles
  within range get ramparts, whichever makes the smaller wall.
- `none`: walled in and nothing more.

One source may add 10 ramparts to the wall in the end and all together
15, counted against the line round the base alone. The cheapest source
is taken first and each has to fit by itself. A source whose miner or
road lies by the room's edge, where no rampart may stand, is left
outside. With a league, no way through the room is shut that the line
round the base leaves open.

**Changing over.** A line that stands is never given up for a plan. The
new line is raised beside it, and only when the line that stands is
whole with its weakest rampart at half the level's goal, storage holds
10,000 energy and no war or enemy force is on. The old line stays the
line for defenders, gates and safe mode until every rampart of the new
one stands and its weakest is as strong as the old line's weakest (or
as strong as builders raise a rampart in peace). Then the new one is
the line, and the old ramparts it made needless are no longer mended.
They decay by themselves, 300 hits every 100 ticks, and still stand in
an enemy's way until then. Nothing is destroyed. A plan made again
keeps the standing line wherever another of the same length would do,
so ramparts do not move for nothing. `explain("Walls ROOM")` shows each
source's verdict, the new line's progress and what it waits for.

### Gates for the league

A rampart is either private (only your creeps pass) or public (every
player's creeps pass). The game has nothing in between. So the bot
keeps every rampart private and opens a gate only like this:

- **Who**: creeps of league members (`league("name")`). Not neutral
  players, not plain allies, never Invaders.
- **When**: only while no creep of anyone outside the league is in the
  room, the threat level is 0, there is no war or siege, no fighting
  creeps were seen next door in the last 300 ticks, and the CPU bucket
  holds 2,000 or more. The tick any of that changes, every gate shuts.
  A stranger has to come in over the room's edge, the line stands at
  least 2 tiles from it, and a shut order works within the same tick,
  so the gate is private again before the stranger can reach it.
- **Which ramparts**: the ones on the line next to the league creep
  (it must come within 2 tiles), or the nearest one when the creep
  says "gate" aloud. Never a rampart over a building or beside the
  controller.
- **Rooms where the line shuts the road** (`explain("Walls ROOM")`
  says so): one way across is kept ready, and its gates open for any
  league creep in the room, armed or not, for the first 150 ticks of
  its visit. Elsewhere armed league creeps get no gate.
- **How long**: while the creep is there, plus 3 ticks. A creep that
  stays beside the line over 30 ticks gets no more until it leaves.
- **Fail-shut**: the Gates process has to renew each gate every tick.
  The main loop shuts every gate not renewed at the end of the tick
  and again at the start of the next. A crash, a skipped process or a
  tick cut short ends with the gates shut.

Other players' creeps do not plan paths through a shut gate, so a
league creep has to walk up to the wall and wait two ticks, or say
"gate". Tell the league that.

What is left as risk: the bot not running at all for two or more
ticks in a row while a gate is open and a stranger walks in beside it;
and league members themselves, once inside. `gates("off")` switches it
all off; `gates("unarmed")` keeps armed league creeps out everywhere.

## How creeps walk

Every creep of ours except the fighters (defenders, guards, siege
creeps, power bank crews) walks through one class,
`src/movement/Mover.ts`. A process or the creep runner says where a
creep should be (`Mover.go`). Nothing moves yet. At the end of the tick,
when all have spoken, `Mover.settle` works out every creep's next step
with the others in view and gives the move orders.

- **One search per walk.** The path is searched once and kept in the
  heap until the creep arrives. The game's own `moveTo` searched again
  every 10 to 20 ticks and stored the path in Memory.
- **Other creeps are not in the plan.** By the time a creep gets there
  they have moved. Meetings are settled when they happen:
  - two creeps walking at each other trade places;
  - an idle creep in the way steps aside, by choice to a tile from which
    it can go on working and that is not a road, and never onto the
    walker's own path. With no such tile the two trade places;
  - a guard or defender gives way too while no enemy is in its room
    (change 0255). Fighters were never moved, because their place in a
    fight is their process's choice. But one only waiting on a
    one-tile passage by the border turned a miner and its hauler back
    for 420 ticks. A defender of a room under siege keeps its post;
  - a creep at work is only moved to a tile from which it can go on
    working. A dismantler, builder or miner on the one free tile beside
    its target stays there and the walker waits or goes round (two
    creeps after the same digging spot used to trade places on it every
    tick, each working every other tick);
  - a miner on its container, an upgrader on its own tile and anything
    that fights are never moved. Neither is another player's creep. The
    walker goes round them, and when there is no way round it waits 5
    ticks before looking again;
  - behind creeps of ours that are walking too (a queue) it waits its
    turn, up to 12 ticks, before trying a way round.
- **Idle creeps keep off the tiles others need** (`Lanes.ts`): a road, a
  passage (a tile that cuts the open ground around it in two when
  taken: a corridor one tile wide, a gate in a wall), a tile beside one
  of our spawns, and the two rows along each edge of the room. A creep
  that has stood on one for 3 ticks steps to a tile beside it that is
  none of these, free, and still in reach of its work. With no such tile
  it stays, and is not asked again for 25 ticks. Our own creeps could ask
  it to move; a league member's creep passing through cannot, and a
  spawn with every tile around it taken cannot put out a creep.
- **Borders.** A path may cross a border on a slant, but the game
  carries a creep straight across, so it can arrive one tile beside its
  path. It then picks the path up at the first tile inside the room, and
  it never stands on an exit tile waiting: with nothing better it takes
  one step into the room.
- **No order that cannot succeed.** Each move order costs 0.2 CPU
  whether the creep moves or not. A creep whose tile ahead is taken this
  tick is given none.
- **Ground is priced by the creep's own body** (`Footing.ts`): the ticks
  a step takes it on road, plain and swamp. A loaded hauler with one MOVE
  for two CARRY follows the road; the same hauler empty tires on nothing
  and cuts straight across, swamp included.
- **A room's cost map** (roads, tiles closed by buildings and by sites of
  buildings) is worked out once and kept 50 ticks (`RoomCosts.ts`). A
  walk that stays inside a room never uses the exit tiles.
- **Work just across a border.** A creep may build from three tiles
  away, but only in its own room. So "within three" of a target in the
  room next door is cut to what lies inside that room and off its exit
  tiles, and a creep working from an exit tile steps in (change 0202).
  Before, haulers stood loaded one tile short of the border until they
  died.

Measured in the traffic test world (`test/movement/Traffic.test.ts`: a
wall with one gate, a road, idle creeps about, another player's creep on
the road), old way against new over 1,000 ticks: 4 haulers delivered 47
loads the old way and 61 the new; 16 haulers 38 and 223, because the old
way jams at the gate; with an idle creep standing in the gate the old
way delivers nothing at all. Path searches fell by more than half in
every case.

`walking()` in the console shows the account: move orders, searches,
creeps asked aside and an estimate of the CPU spent on walking.
`walking("stock")` switches every creep back to the game's own `moveTo`
at once, without new code; `walking("new")` undoes it.


### Haulers for what the upgraders take out of storage

The number of haulers of a room is counted from its own sources, plus
what its standing upgraders use beyond those sources: that energy
comes out of storage, where remote crews bring it, and has to be
carried on to the upgraders' container. Without this a room rich from
its remote sources piled energy up in storage while its spawn stood
empty (seen live: 49,500 in storage, 63 in the spawn). See note 0163.

### The housekeeper

With energy in storage and three or more haulers, one hauler keeps
house: it carries only from storage to the spawn, extensions and
towers, and waits loaded beside storage in between. The others can
all be away at the sources or on the long round to the upgraders'
container without the spawn running dry. With nothing urgent open it
also loads the link beside storage that feeds the upgraders: it stands
within two tiles of it anyway. See notes 0164 and 0216.

The housekeeper is made for the job and made small: at most 900
energy, 12 CARRY and 6 MOVE, 54 ticks at the spawn. It is one of the
haulers the room asks for, not one more, and is asked for only where
the standing count is three or more and the spawn holds 2,300 (the
large haulers): below that a hauler costs little more than it would. Before, the job fell to one
of the full-size haulers (2,250 energy, 132 ticks), which then stood
64% of its time beside storage, in a room whose spawn was 97% busy
(change note 0262).

### A fight stays in its room, and a scout that stepped back waits

Two more ways of going back and forth over a border, both seen live
on 2026-12-27 between home and the room south of it, where an Invader
stood four tiles inside:

- **A guard's fighting walks are searched in its own room only.** The
  guard had come in by one of two openings; the Invader stood behind
  rock, nearer the other one. The game's search found the short way:
  out over the border and in again by the other opening. From a border
  tile that is no step at all, so the guard stood still and was carried
  out, and its travel task sent it back in. Now the walk goes round
  inside the room. The same holds for the Source Keeper hunters.
- **A scout that stepped back from armed creeps waits at home** before
  it looks again: until the Invaders it saw have died of age, at least
  20 and at most 100 ticks. Before, it was sent in again on the next
  tick. `explain("Scout")` says how long it still waits.

### Openings that lead nowhere

A creep crossing a room that finds the part it walked into shut off
from the edge it needs (rock, or somebody's walls) writes that opening
down in `Memory.pockets`, with the edge it wanted, walks back out and
takes another opening. Creeps bound for the same edge avoid the
opening for 20,000 ticks; creeps bound elsewhere are not turned away.
If every opening into the next room is marked, the marks are set
aside, and a creep never marks a room because of marks on the room
ahead.

## CPU: what runs when things get tight

Each process has a priority: critical, high, normal or low.

- **Critical** always runs.
- **High** stops being started once 95 % of the tick's CPU limit is used.
- **Normal** stops at 75 %.
- **Low** stops at 55 %.

Three refinements:

- **Bucket.** When your saved CPU (the bucket) is under 1,000, all three
  limits are multiplied by 0.7. When it is 9,500 or more, low and normal
  get 15 points more room.
- **Prediction.** A process is skipped if its usual cost would push the
  tick over its limit, not only when the limit is already passed.
  Each tick it is skipped, that usual cost is counted 2 % lower. The
  usual cost is only measured on a run, so without this one very long
  run (planning a rampart line in a fresh heap cost 94 CPU against a
  limit of 60) shut a process out for good, with a full bucket. Now it
  is let in again within about 50 quiet ticks (change note 0257).
- **Aging.** A process that has waited more than 50 ticks is treated as
  one level more important, so nothing is squeezed out forever. Nothing is
  ever promoted to critical.

Inside a level, whoever has waited longest goes first.

The creep runner also watches the game's hard limit for one tick (the
CPU limit plus the bucket, 500 at most). Within 8 CPU of it the
remaining creeps keep their tasks and go first next tick, because a
tick the game cuts off loses its Memory changes.

### When CPU stays short: thrift

Skipping processes only helps on a single long tick. Most CPU goes to the
orders creeps give the game (0.2 each), and those depend on how many
creeps there are. So a lasting shortage is answered by keeping fewer
optional creeps (`src/kernel/Thrift.ts`):

- Every 100 ticks the bucket is looked at. Under 4,000 **and lower than
  at the last look**: one thrift level is added, at most one in 500 ticks
  (at once when it is under 1,500), up to 4.
- Each level takes one remote source off every colony, the worst one
  first. Its crew is not replaced, and the extra upgraders that its
  energy fed are no longer ordered. From level 1 no crews go to power
  banks or deposits either.
- Over 7,000 and not falling: one level comes off, at most one in 1,000
  ticks.
- A low bucket that is filling up again changes nothing. That is the
  case right after a pixel was made. The drop from the pixel itself is
  never counted: a look with a pixel made since the last one compares
  nothing, and for 1,000 ticks after a pixel only a fall of 300 between
  two looks counts as falling (change note 0100).

`thrift()` in the console shows the level. What thrift cannot do is give
up a room: if the home rooms alone need more than the limit, the bucket
stays empty. Expansion looks at the CPU account before claiming a room so
that this does not come about.

How the bot grows with rooms is measured by `test/empire` (several
colonies in one simulated world): every colony adds about 16,000
characters of Memory, 24 processes and its creeps' orders; nothing grows
faster than the number of rooms.

### Where the CPU goes

Three sums are kept between ticks instead of being made every tick,
because what they rest on changes slowly. Which remote sources would
pay, which are chosen, their roads and the reserving are worked out
every `REMOTE_JUDGE_TICKS` (10), and at once when the number wanted,
the spawn's size, the list worked or danger in a worked room changes;
creeps are still directed and wishes posted every tick. A body for a
given kind and energy is built once and remembered. The rooms within
reach for a new colony are kept for 50 ticks.

`cpu()` in the console shows the account (`src/kernel/CpuAccount.ts`):
the average CPU of a tick; what each colony costs (its processes and
its creeps carrying out tasks); what each kind of creep costs, in all
and per creep; what reading Memory and walking cost; and how many more
colonies like the present ones fit under the limit with a fifth of it
kept free. The kernel and the creep runner report every piece as it
runs, and the sums are averaged per tick, so a process that runs every
tenth tick shows a tenth of its cost. It also lists what each kind of
process costs over all colonies together (those above 0.05), and for a
process that times its own steps, what each step costs: the outposts,
hauling and defense processes do. The numbers live in the heap and
are relearned after new code is loaded; the estimate of further
colonies appears after 100 ticks.

## When something goes wrong

- **A rampart has just been built.** The game builds it with 1 hit and
  takes 300 off every 100 ticks, so it is gone 100 ticks later unless it
  is mended. Builders and towers do that; while the colony has no
  builder yet, pioneers do (their duty "shore").
- **A process throws an error.** It is logged with the process's name. The
  other processes run normally. The process tries again on its next turn.
- **It fails 3 times in a row.** It is restarted: the processes it started
  are removed, what it had saved is discarded (except which room it is
  for), and you get one email.
- **A room loses its spawn.** You get one email. While the new spawn is
  being built, every upgrader leaves the controller and builds it,
  haulers hand energy to the creeps building it where they stand, and
  the upgraders' container gets nothing. The controller is still kept
  from losing a level. With several rooms, the nearest one with a spawn
  also sends settlers.
- **A room is lost.** Its processes stop, its creeps join the nearest
  room we still own, and what Memory held about it is cleared. The record
  of the last room is kept while we own nothing: that is how a respawn
  is recognised.
- **The controller's downgrade timer.** The game refuses safe mode once
  the timer is under half its full length minus 5,000 ticks (15,000 at
  level 4, 95,000 at level 8), and a new level starts the timer at
  exactly half. So whoever carries energy tops the timer up as soon as
  it comes within 3,000 ticks of that line, before building, and nothing
  holds upgrading back below it. `why(creep)` then says "keeping the
  downgrade timer above ...".
- **A creep stands where something is being built.** The game builds
  nothing solid (an extension, tower, spawn, storage and the like) while
  a creep is on its tile. A creep of ours found there, the builder
  itself included, takes one step onto free ground and the builder
  keeps the job.
- **A global reset.** The game discards all in-memory objects from time to
  time. The kernel rebuilds every process from the saved table on the next
  tick. Nothing should behave differently.
- **New code no longer has a process type that Memory mentions.** That
  process and its children are removed and a warning is logged.
- **Memory is from the old bot or an older layout.** It is wiped once and
  the tree starts fresh.

## Console commands

```
why("hauler_1234_1")           what one creep is doing, who told it, why
stages()                       each colony's stage and aim
usage()                        what the spawn's time and energy go to, per job
usage("W24S27")                the same for one colony
cpu()                          where the CPU goes: per colony, per kind of creep, and how many more colonies fit
thrift()                       what is given up while the account is short of CPU, and when
walking()                      how creeps walk and what it costs; walking("stock") falls back to the game's own moveTo
players()                      every player on record, their stance and what they did
ally("name")                   treat a player as cooperative
unally("name")                 back to neutral
forgive("name")                clear a player's hostility now
power()                        account power level, our power creeps, the next step
powerDo("create Operator1")    create a power creep, or powerDo("upgrade NAME POWER")
powerRoom("W24S27")            let operators switch power on in a room (unpowerRoom undoes the permission)
tree()                         everything running
tree("W24S27")                 only lines whose name contains this
explain("Colony W24S27")       what one process is doing and why
explain("Outposts W24S27")     which rooms it harvests, and why not the others
explain("Intel")               players seen and their rooms, latest changes, every room on record
explain("Scout W24S27")        which rooms still wait for a look, near and in the wide sweep
explain("Observer W24S27")     what the observer is doing (from level 8)
explain("Expansion")           which room is next, the scores, who sends settlers
explain("Guard W24S27")        Invaders next door and the guards sent
explain("Links W24S27")        the link plan and what was sent
explain("Walls W24S27")        the rampart line and how far it is built
explain("Gates W24S27")        gates open for the league right now, who was refused and why
gates()                        the ally gates: gates("off"), gates("unarmed"), gates("on")
explain(2)                     the same, by process number
siegeplan("W24S27")            what breaking a room in sight would take; on our own room, where it is weakest
besiege("W1N1", "threat")      name a room for a siege: the bot scouts it and sends a squad if it can; unsiege calls it off, sieges lists
besiege("W1N1", "ally", "NAME", 75800000)  a joint siege with a league member, walking in at that game tick
nuke("W1N1")                   what a nuke on a listed room would do; nuke("W1N1", "launch") launches it and cannot be taken back
log.level("debug")             show more detail from everything
log.level("debug", "Colony")   more detail from names starting with "Colony"
log.level("info")              back to normal
```

Reading a tree line:

```
└─ Colony W24S27   cpu 0.2   controller level 2, energy 300/550
   name            avg cost  the process's own one-line status
```

Extra markers appear when relevant: `sleeping 7` (resting for 7 more
ticks), `WAITING for CPU x3` (skipped 3 ticks running), `CRASHED x2`.

## Where to change things

| You want | Edit |
|---|---|
| More or fewer creeps of a kind, spawn priorities, patience | `src/config/Tuning.ts` |
| Which site is built first, what building takes ahead of upgrading | `src/build/BuildOrder.ts`; `SITE_NEARLY_DONE_SHARE` and `BUILD_BEFORE_UPGRADE` in `src/config/Tuning.ts` |
| A different order of jobs for pioneers or builders | the `DUTIES` list at the top of `PioneerProcess.ts` or `BuildProcess.ts` |
| Different body shapes | `src/creeps/Bodies.ts` |
| Different delivery priorities for haulers | the demand list in `HaulingProcess.ts` |
| Where structures are placed | `src/layout/Placement.ts` and `BuildProcess.ts` |
| What counts as a hostile act, who may be attacked, when a player becomes cooperative | `src/conduct/Rules.ts` (one function per rule) |
| How long hostility lasts, staging thresholds, the controller sign | the Conduct block in `src/config/Tuning.ts` |
| When guards are sent next door, their numbers and body | `src/defense/GuardPlan.ts`, `Bodies.guard`, `GUARDS_MAX` and `GUARD_MARGIN` in `src/config/Tuning.ts` |
| Where the rampart line runs, its margin, how many sites at a time | `src/defense/WallPlan.ts`, `WallProcess.ts`, the rampart line block in `src/config/Tuning.ts` |
| Which sources come inside the ramparts, how many ramparts that may cost, when they are built | `src/defense/SourceLine.ts`, `WallProcess.ts`, the `SOURCE_LINE_` values in `src/config/Tuning.ts` |
| How strong ramparts are kept | `RAMPART_HITS` in `src/config/Tuning.ts` |
| Nubs in front of the line: from which level, after what share of the goal, least stretch | `NOTCH_*` in `src/config/Tuning.ts`, rule in `src/defense/NotchPlan.ts` |
| The schedule a rampart line rises on before a room opens | `WALL_PACE_*` in `src/config/Tuning.ts`, rule in `src/defense/WallPace.ts` |
| Threat levels, tower targeting | `src/defense/ThreatModel.ts`, `TowerPlan.ts` |
| Defender numbers, flee distances, rampart strength | the Defense block in `src/config/Tuning.ts` |
| How much income a colony aims for, the 1.5 return rule, haulers per source, how long a room is avoided | the Outposts block in `src/config/Tuning.ts` |
| When links are built and how much they send at a time | `LINK_MIN_DISTANCE` and `LINK_SEND_MIN` in `src/config/Tuning.ts`; tiles in `Placement.coreSpots` and `Placement.controllerLinkSpot` |
| Which rooms may be claimed, and how they are scored | `ExpansionPlan.refusal` and `ExpansionPlan.score` in `src/expansion/ExpansionPlan.ts`; the Expansion block in `src/config/Tuning.ts` |
| Where a new room's first spawn goes | `Placement.spawnSpot` in `src/layout/Placement.ts` |
| How creeps walk, who steps aside for whom, how long a held-up creep waits | `src/movement/Mover.ts`, `Standing.ts`; the Walking block in `src/config/Tuning.ts` |
| Which rooms creeps may walk through | `SafeRoute.passable` in `src/world/SafeRoute.ts` |
| Which rooms may be harvested | `OutpostPlan.refusal` in `src/outposts/OutpostPlan.ts` (one line per rule) |
| Stage boundaries | `src/config/Stages.ts` |
| Different CPU limits, aging, crash tolerance | `src/config/Tuning.ts` |
| A new behaviour | Add a process class under `src/processes/`, register it in `registerAll.ts`, and have its parent call `ensureChild` |
| What a process reports | Its `status()` and `explain()` methods |
| A new console command | `Explain.install` in `src/kernel/Explain.ts` |

## Known limits and ideas for later

Core colony:

- **No walls, storage or links are planned yet,** and roads stop at the
  room edge. Creep bodies do not yet use fewer MOVE parts on roads.
- **Towers hold fire until attacked or staged against**, by your rule,
  except against a large force near the base (see "What counts as a
  hostile act"). A small attacker who does not wait around gets the
  first shot, and a creep killed
  in one hit by an unseen attacker is not attributed to anyone yet.
- **Defenders are close-combat only** and do not kite or work with towers.
  Workers that step away may walk back toward the same attacker.
- **Only rooms right next door are considered** for remote sources. A
  remote miner already alive when its room becomes reserved stays the
  small one until it dies.
- **Guards fight Invaders only, and only next door.** They do not heal,
  do not escort settlers, and do not fight other players in outposts.
  After a core is destroyed its reservation still runs down for a while
  before the room can be harvested again.
- **Outposts are not yet shifted between colonies.** With one colony there
  is nothing to shift; with several, each takes from its own neighbours.
- **A room that loses its only spawn** gets a new spawn site and
  settlers from a colony within 2 rooms, if one is strong enough. With
  no such colony it is not rebuilt.
- **Hauler count is an estimate** from straight-line distance, not from
  measured trips. It errs on the generous side. The design's measured
  throughput and a shared contract board come with storage.
- **Extension placement is a simple checkerboard around the first spawn.**
  It avoids sources, the controller and the mineral but knows nothing
  about exits or future roads.
- **Miners in stage 1 drop what they dig on the ground.** A pile loses
  about 1 energy a tick, so four small miners cost about 4 a tick until
  the containers are built in stage 2. That is far less than the energy
  left in the sources without them.
- **Idle haulers walk to a waiting area** 7 to 10 tiles from the spawn,
  chosen once per room to be clear of the sources and controller
  (`src/layout/Parking.ts`). Other idle creeps still stand where they
  stopped and can get in the way.
- **Upgraders use a slow, heavy body** once the controller container
  exists. If that container is destroyed they walk slowly to the sources.
- **The stage table is not yet the single switch the design describes.**
  Each process checks the stage itself.
- The simulator used in tests has two kinds of world. In the default
  one creeps share tiles and walk in straight lines through anything,
  with tiredness only where a test switches it on; real timings are
  slower than those tests show. With `sim.solid = true` the world is as
  tight as the game's: creeps block each other, move orders are settled
  together at the end of the tick the way the engine settles them, the
  path search is a real one, nothing walks through buildings, sources
  or rock, and a new creep leaves its spawn onto a free tile or waits.
  In both, a creep that ends a tick on an exit tile is carried into the
  room beyond, and creeps carried out and straight back are counted
  (`sim.bounces`). Ramparts decay as in the game; roads and containers
  in our own rooms do not.

Kernel:

- The recent-decision notes shown by `explain` are kept in working memory
  only, so they are empty right after a global reset. Saving them would
  cost Memory space; worth revisiting if resets hide useful history.
- CPU averages are also relearned after a reset, so prediction is blind
  for the first run of each process.
- Wiping Memory on a layout change is blunt. Once the bot holds valuable
  long-lived data (room plans, player records), layout changes should
  migrate that data instead of discarding it.
- A process restarted after 3 crashes will crash again if the cause is a
  bug in the code rather than bad saved data. It will then email at most
  once an hour.
- Aging uses a fixed 50 ticks for every process. Some slow jobs could
  tolerate far longer waits.

## Built ahead, not yet seen live

Code that waits for a level, a room or an event the live colony has not
reached. Each line says what to look for the first time it runs. A line
is removed once a live check has seen it work.

| What | Runs when | Look for | Change note |
|---|---|---|---|
| Sources inside the rampart line, and the change-over to a new line | Level 4 with storage: the line is planned again round base and sources. Change-over starts when the standing line is whole and half raised, storage holds 10,000 energy, no enemy about | `explain("Walls ROOM")` listing each source as inside or left outside with the cost, and "A new line of N tiles is being raised"; "Placed N rampart sites on the new line" in its log; later "The new rampart line ... is the line from now on" with the old ramparts' hits falling and none mended; a rampart over each miner | 0142, 0157 |
| Invader strongholds | Controller level 6, and a stronghold (core above level 0) known within 4 rooms | `explain("Strongholds ROOM")` listing it with "Leave it alone", "Wait for it to go" or "Attack" and the numbers; on an attack, creeps of role fort, "The squad goes into ROOM", then "The core ... is destroyed" and loot arriving in the terminal; hunters staying in a keeper room while a stronghold there still deploys. Rules and costs: `docs/guide/strongholds.md` | 0132 |
| Sharing boost compounds | Two rooms with terminals, one with a lab holding under 1,500 of a compound another holds over 3,000 of | "sends 1500 XUH2O to ..." in `explain("Share")`; a room under attack served first | 0068 |
| Boosted upgraders | Labs and 30 GH, GH2O (or XGH2O at level 8) per WORK part in the room | "goes to the labs for 450 GH" in Upgrade's log; the upgrader's WORK parts boosted; "Boosted so far" rising in `explain("Upgrade ROOM")`; it gives up after 300 ticks if the labs are busy | 0068 |
| Factory: bars, batteries, higher goods | A factory (level 7) and a mineral over 60,000, energy over 600,000, or a power creep running the factory | "The factory makes X_bar next" (or battery, or a level's good) in the Trade log; the keeper carrying bars and batteries to storage; bars above 2,000 offered for sale | 0066 |
| Gates in the rampart line for the league | A league member's creep comes within 2 tiles of the line of a room we own (or anywhere in W29S24, whose line shuts the road), and no other player's creep is in the room | "Opened N gates at ... for NAME" in `explain("Gates ROOM")`, the creep walking through, "Gates shut" a few ticks later; no rampart left public afterwards; shut at once when a stranger enters | 0131 |
| Walking round another player's creep | A league member's or other player's creep stands on a path of ours | Our creep going round it after one tick, not standing behind it; with no way round, trying again every 5 ticks | 0067 |
| Market: selling surplus | A terminal, and finished goods, bars over 2,000 or a base mineral over 20,000 in the room | "Sold N X at P" or "Placed a sell order" in `explain("Trade ROOM")`; no sale under 85% of the usual price once credits exist; `market()` totals rising | 0064 |
| Market: buying for the labs | Three labs, credits above 10,000, a base mineral under 1,000 | "Bought N X at P ... for the labs" in the log; credits never under the reserve; nothing bought with `market("buy off")` | 0064 |
| Power creeps | You have an account power level, have typed the `powerDo` steps from `power()`, and opened a room with `powerRoom` | `explain("Operators")` showing the operator spawned at the power spawn, "switching power on", then "making ops"; its ops rising; extensions refilled in one go when spawn energy is low | 0065 |
| Second and third spawn | Level 7 and level 8, storage standing | "Placed a spawn site ... spawn 2 of 2" in Build, on a free base tile near storage; once built, two creeps being made at once in `explain("Spawn ROOM")` | 0060 |
| Power spawn and nuker | Level 8 and 100,000 energy in storage | A power spawn site near storage, then a nuker site; the keeper's moves "power for the power spawn" and "energy for the nuker" in `explain("Trade ROOM")`; the nuker line there; no launch without your command | 0060 |
| Upgrading capped at level 8 | Level 8 | One upgrader wanted, no excess upgraders; "at most 15 energy a tick" in `explain("Upgrade ROOM")` | 0060 |
| Power banks | Level 8, storage with 200,000 energy, a bank of about 2,700 power or more noted within 3 rooms | In `explain("Bank ROOM")` the bank with its price in energy for each power, then "breaking the bank"; a healer made first, then an attacker; the attacker's hits staying above 60%; carriers arriving as the bank falls; the power in storage and the crew gone afterwards. With an observer: highway rooms looked at every 400 ticks | 0062, 0066 |
| Power spawn | Level 8, a power spawn standing and loaded, storage with 150,000 energy | `explain("Power ROOM")` saying "processing power" and the count rising by one a tick; the account power level moving | 0062 |
| Remote sources beyond next door | Remote sources are wanted and a source further off returns more than one next door, or a place is free | In `explain("Outposts ROOM")` a line for a room that shares no exit with ours, "through ROOM"; its miner and haulers walking through that room; a switch of source only at 1.3 times the return | 0058 |
| Observer | Level 8 with storage standing | An observer site near the spawn; once built, `explain("Observer ROOM")` counting rooms looked at, rooms far beyond scout reach appearing in `explain("Intel")`, and no scout made for rooms within 7 | 0057 |
| Scouts crossing a league room, and leaving it | The sweep reaches a room behind a league member's room | The scout walking through, the room behind on record, and the scout not left standing in the member's room | 0057 |
| Sharing between our rooms | Two of our rooms have a terminal and storage | "sends ... to ..." in `explain("Share")`; in the sending room's Trade the keeper bringing the goods to the terminal, then "Sent"; the mineral arriving in the other terminal | 0052 |
| Standing reserver and the faster upgrade budget | Level 3 (800 energy), a room next door mined by us alone | One reserver standing at that room's controller, replaced before it dies; the source there holds 3,000; unused energy in Upgrade stays under about 3,000 | 0055 |
| Boosted defenders | A room with labs and boost compounds is attacked | A new defender walking to the lab block first; "boosting" above 0 in Defense's state; its parts boosted; not away from the wall longer than 80 ticks | 0054 |
| Labs and boosts | Storage stands (block set aside); level 6 (labs built) | "Set aside the 4 by 4 block" in Build at level 4; at level 6 three lab sites inside it, "The labs make ... next" in Labs, the keeper loading the two middle labs; nothing else built on the block | 0051 |
| Ramparts beside the controller | Level 3, after the tower and its rampart | One rampart site at a time on the free tiles beside the controller; upgraders still reach their container | 0044 |
| Leftovers of an earlier owner | A room we own holds built walls or another player's buildings | "Removed a leftover" in the log only for a wall that shuts off a source, the controller, the mineral or an exit; all others still standing | 0044 |
| Fall back to the core | Armed enemies deal twice what our fighters do and nothing can be killed | "Falling back to the core" in Defense; fighters within 2 tiles of the tower | 0039 |
| Fight at the building once the line is passed | Armed enemies stand behind the rampart line | "armed enemies are behind the rampart line" in Defense; fighters beside the spawn, tower or storage the enemy is at, striking it | 0180 |
| Defence reserve | Storage at level 4 | Builders stop drawing below half the reserve; extra upgraders only above it | 0039 |
| Claiming at 3 to 4 rooms' distance | Level 3 and a free agreed room | A claimer and settlers leaving for an agreed room; nothing sent to a room off the list | 0038 |
| Wanted rooms | The bot would use a room outside the agreed list | An entry in `Memory.wanted` with the reason | 0038 |
| Deference and back-off toward the league | A league member digs where we would, or attacks our creeps away from home | "our ally works there" as a refusal; the room left alone for 5,000 ticks after an attack | 0038 |
| Any room rebuilds a lost spawn | One of several rooms loses its spawn | Settlers from the nearest room with a spawn | 0037 |
| Rampart line from the first tower | Level 3, tower standing, safe mode under 5,000 ticks | "Planned a rampart line" in the log; all its ramparts standing about 1,500 ticks later; upgrading goes on beside it | 0046 |
| Rampart line that leaves the road open | When the line is planned | `explain("Walls ROOM")` names no shut sides; if it does, tell the owner | 0045 |
| Claiming an agreed room once its owner is gone | An agreed room owned by a player outside the league | A scout looks in every 6,000 ticks; the claim follows within 1,500 ticks of the room being empty; a partner's workers produce a `Memory.wanted` entry, not a claim | 0045 |
| An earlier owner's buildings | A room we own holds another player's buildings | Their energy fetched like a container's; "Removed an earlier owner's ..." only for a kind we could not build otherwise; nothing removed that holds minerals | 0049 |
| Battle model: boosts, tower energy, repair, age | Nothing sets these yet | - | 0042 |
| Siege of a named room | You type `besiege("ROOM")`; nothing else starts it | A Siege process in `ps()`; one scout; a notification "not started" with the reason, or siege creeps made only when no other wish is open and storage is above the reserve plus 20,000; `explain("Siege")` shows the step | 0045 |
| Siege: draining towers | A named room whose towers are too strong to stand under, spend more than its sources earn, and have little stored | Healers only, in a block of four at the target's edge; "its towers are empty" as a notification, then wreckers | 0047 |
| Siege: boosted squads | Labs exist and hand in a boost service; a named room that needs boosts; compounds for two squads in stock | "boosted, tier N" in `explain("Siege")`; siege creeps at the labs before they leave; or a notification naming the compounds that are short | 0048 |
| Siege: nukes and power creeps | Level 8 with a loaded nuker, outside respawn areas, and you type `nuke("ROOM", "launch")`; power creeps: a named room that uses them | A "Nuke:" line in `siegeplan`; "our nuke lands there" in `explain("Siege")`; no creep of ours in the room at the landing | 0050 |
| Siege: wearing towers down from the border | A named room that can be neither entered nor drained, a home of level 6 or more, and towers that fire at the border | "probing the border", then "bouncing at X,Y: the towers have spent about N energy on it, we M" in `explain("Siege")` | 0052 |
| Siege: raiding outposts | You type `besiege("ROOM", "outposts")` | Two `siegeRaid` creeps at most; "raiding ROOM: N of OWNER's creeps there" in `explain("Siege")`; a notification when it ends, with what each side lost | 0053 |
| Source Keeper rooms | Level 6 (2,300 spawn energy, a pair of hunters) or level 7 (one hunter) with storage, a keeper room on record, and remote sources wanted | In `explain("Outposts ROOM")` the line "ROOM is a Source Keeper room: ... return N times the cost"; a `hunter` creep ordered right after the first miner for that room; in `explain("Keepers ROOM")` each lair with "keeper alive" or "next keeper in", and the kill count rising; miners standing 5 tiles back while a keeper lives; no miner or hauler dying there | 0069 |
| Siege: forming up, and raids as the fallback | A named room; the fallback when it cannot be entered, drained or worn down | "raiding its outposts meanwhile" in `explain("Siege")`; a squad that waits just inside the border for its last creep, each creep on a tile of its own away from the crossing and the wall; "closing up" in the squad's log; "No second entry: ..." in a withdrawal notice; a ranged fighter stepping away from a rampart with a melee defender in it | 0060, 0165, 0166, 0168 to 0174 |
| Siege: the way to the wall | A named room, once the scout has looked | `doors`, `aims` and `aim` in the siege's memory; the squad entering beside the wall it breaks first; "marches as a column" behaviour in a narrow passage; a notification "a wall is down, but the squad comes home: ..." where the walk to the next wall cannot be healed; "wearing down costs more than it takes" when border bouncing loses; "a wall is down; the squad gathers inside the gap" before a walk to the next wall | 0195, 0196, 0198 to 0201, 0205 to 0213, 0215, 0218 to 0222, 0224, 0249, 0253 |
| Siege: watching a beaten room | You type `besiege("ROOM", "claim")` and its towers and spawns have fallen | "beaten: no tower or spawn ... free in about N ticks" in `explain("Siege")`; later a notification "its controller is free" | 0065 |
| Siege: pull back and return | A squad withdraws from a besieged room and could still win with at most six more creeps | A notification "the squad pulled back: ... goes in again"; "healing next door before going in again" in `explain("Siege")` | 0073 |
| Siege: the ally leaves | A joint siege (`besiege("ROOM", "ally", ...)`) where the ally's creeps were seen and then none for 200 ticks | A notification "no creep of NAME has been in the room for 200 ticks ... off the siege list" | 0075 |
| Siege: what the ally lacks | A joint siege planned while the ally's creeps are in the room | A notification "the ally has no ranged fighter there, so the squad brings ..." | 0077 |
| Siege: shooting a wall from a distance | A named room whose melee defenders strike harder at the wall than a squad heals, and where no tower fires | "shot down from out of the defenders' reach, N wall tile(s) ..." in `explain("Siege")`; a squad of ranged fighters and healers with no wreckers | 0096 |
| Siege: safety net | A siege's step throws an error three ticks in a row | A notification "stopped by an error in the siege code ..."; the creeps walk home and are recycled | 0078 |
| Siege: defenders remembered | A squad met fighters in a besieged room that are out of sight at the next look | "counting the defenders met there at tick N ..." in `explain("Siege")` and in the reason for waiting | 0083 |
| Siege: defenders counted | A named room with creeps of its owner in it | "Defenders seen: N that can fight" in `siegeplan("ROOM")`; more ranged fighters in the squad | 0071 |
| Siege: blocking safe mode | A besieged room with a safe mode in hand and a controller that can be walked up to | One creep with CLAIM made after the squad is complete; a notification "its safe mode is blocked for 1000 ticks" | 0064 |
| Siege: joint start and nukes in flight | `besiege("ROOM", "ally", "NAME", TICK)`; any nuke seen in a besieged room | "the joint siege with NAME starts at tick N" or "a nuke lands in ROOM at tick N: waiting next door" in `explain("Siege")` | 0064 |
| More builders for unused energy; extensions before ramparts in quiet times | Before storage, with sites waiting and over 1,500 energy unused in containers; any time no enemy is about | Builders rise above 2 (at most 5) only then; at level 3 the new extensions are finished before the rampart line | 0059 |
| Links at far sources | Level 5 with storage, a source 15 or more steps from storage | `explain("Links ROOM")` lists the source with its link tile; its next miner has 2 CARRY; "from sources to the controller" and "to storage" count up; fewer haulers walk to that source | 0063 |
| Enemy CLAIM creeps first; enemy TOUGH boosts counted | An enemy with CLAIM parts, or with boosted TOUGH parts, is in a room of ours | Towers and defenders all on the CLAIM creep; no tower fire on a creep whose TOUGH parts and healers undo it | 0066 |
| Room scoring by mineral, free sources next door and terminal reach | A colony is ready to found another | `explain("Expansion")` lists "mineral X (new to us)" and "N free sources next door" beside each score | 0066 |
| Haulers of up to 16 sets; hauler numbers from the real path | Spawn capacity 2,300 (level 6); the path measure from stage 2 | `explain("Spawn ROOM")` shows haulers of up to 48 parts and fewer of them; the hauler count changes little in an open room and rises where a wall stands between a source and the spawn | 0068 |
| Small second hauler (4 sets) beside one large one | Spawn capacity 2,300 and the carrying needs only one large hauler; not while an enemy force is near | `explain("Spawn ROOM")` or the creep list shows one hauler of 12 parts; watch that the spawn does not wait for energy | 0099 |
| Ranged guards against a hostile player's raiders at outposts | A player marked Hostile has fighting creeps in a room where we dig | `explain("Guard ROOM")` says "fighting creeps of a hostile player ... ranged guard wanted"; the guard keeps three tiles off close fighters; harvesting resumes after the kill | 0070 |
| A pair of hunters at level 6 | Level 6 with storage and 2,300 spawn energy, a keeper room on record that pays, and remote sources wanted | In `explain("Keepers ROOM")` the line "Two hunters of 16 parts for 2000 energy each fight side by side"; two `hunter` creeps standing next to each other 3 tiles from a keeper, neither dropping under half its hits; the kill count rising | 0083 |
| Several hunters against a stronger Invader group | A keeper room is worked, an Invader group appears that one hunter leaves, and storage holds 30,000 energy | In `explain("Keepers ROOM")` the line "N hunters together can clear them; M alive, waiting at home for the rest", then the decision "N hunters go in together against ..." and "has cleared the Invader creeps"; no hunter lost | 0090 |
| Hunters leave a stronghold | A keeper room is worked and an Invader stronghold appears in it | The decision "An Invader stronghold stands in ROOM: the hunters leave it until the stronghold is gone" in `explain("Keepers ROOM")`; no hunter lost to its towers | 0093 |
| Raid share counted | A keeper room is worked | `explain("Keepers ROOM")` shows "Invaders kept the crews out for N of the M room-ticks counted"; after 20,000 room-ticks the keeper room line in `explain("Outposts ROOM")` names that percentage where it said 20% | 0084 |
| Keeper room minerals | A keeper room is worked (level 7), an extractor stands on its mineral, storage holds 20,000 energy and under 100,000 of that mineral | In `explain("Keepers ROOM")` the line "mineral X at x,y ... dug by one miner" and "4 lairs to keep clear"; a `lairDigger` creep walking between storage and the mineral; that mineral rising in storage by about 500 a trip; the miner never hurt by a keeper | 0079 |
| Hunter clears Invader groups | A keeper room is worked and Invader creeps appear in it (after about 100,000 energy dug there, with a stronghold in the sector) | In `explain("Keepers ROOM")` the decision "hunter_N takes on 2 Invader creeps ..." and then "has cleared the Invader creeps", with the crews back within a few ticks; or "leaves ... too strong for one hunter" and the hunter alive at home | 0076 |
| Center rooms get a larger miner | A room on record with sources of 4,000 and no lairs is chosen as a remote room, and the spawn holds 1,100 energy or more | The `remoteMiner` for that room has 7 or 8 WORK parts, and its source runs empty just before each refill | 0073 |
| Safe modes from ghodium; level 8 rooms feed younger rooms | A keeper (level 6), 1,000 ghodium and fewer than 3 safe modes in stock; a level 8 room with over 300,000 energy and a younger room with a terminal | `explain("Trade ROOM")` shows "Safe modes in stock" and the move "1000 G from storage to controller", then the decision "Made a safe mode"; `explain("Share")` lists a 20,000 energy send to the younger room | 0069 |
| One colony per remote source, the nearer one | We own two or more rooms within reach of the same source | `explain("Outposts ROOM")` of the farther colony says "left to our colony X"; no source has miners from two colonies | 0071 |
| Defence compounds kept loaded in labs while on alert | Labs with at least two output labs, a fighting compound in stock (600 or more), and an enemy about or a war | `explain("Labs ROOM")` says "Kept loaded for defenders while on alert"; a new defender is boosted within a few ticks of leaving the spawn | 0072 |
| No new room while CPU is short; Source Keeper room and highway nearby in the room score | Two or more rooms allowed by GCL; the CPU account has settled | `explain("Expansion")` lists "a Source Keeper room next door" or "N rooms from a highway" beside a candidate, and says "the CPU measured leaves no room for another colony" when that stops it | 0073 |
| Towers shoot a hostile player's power creep first | A power creep of a player marked Hostile is in a room of ours with a tower | Every tower fires on it ahead of other targets; a power that shuts down a spawn, tower, source or terminal of ours shows as a hostile act in `players()` | 0074 |
| Larger upgraders below level 8 | A controller container or link stands and the spawn holds 1,800 energy or more (level 5 with all extensions) | One standing upgrader with more than 15 WORK and two MOVE; "wants" in `explain("Upgrade ROOM")` lower than before for the same budget; at level 8 still 15 WORK | 0086 |
| Road behind the rampart line | Level 4, storage standing, a rampart line planned, every other road built | Road sites on the tiles just inside the line, nearest the base first; "the one behind the rampart line" in Build's road text | 0086 |
| Towers placed where they cover the rampart line best | A tower is allowed and not yet sited (first at level 3) | The tower site is not simply the nearest free tile to the spawn but, of the 16 nearest within 5 tiles, the one nearest the weakest stretch of the line (or of the exits before a line is planned) | 0077 |
| Upgraders hand their boost back | A boosted upgrader near the end of its life, labs standing, no enemies | "handed its boost back at the labs" in Upgrade's log; "so far" rising in `explain("Upgrade ROOM")`; the keeper picks up the pile by the labs | 0075 |
| Goods moved between factories | Two rooms with terminals, one with a factory that has a level | `explain("Share")` shows a send of a bar or a good "…'s level N factory makes goods from …"; the receiving factory then makes its level's goods | 0076 |
| Nuke watch: owner told, ramparts raised over key buildings | A nuke is on its way to a room of ours | A game notification with the landing tile and time; `explain("Nukes ROOM")` lists each rampart and its hits against the need; builders say "a nuke is coming" | 0078 |
| Creeps walk out before a nuke lands; spawn held | A nuke lands in a room of ours within 300 ticks (spawn: 450) | The room empties of our creeps, `explain("Spawn ROOM")` says "a nuke lands here in N ticks", and they are back at work a few ticks after the landing | 0080 |
| Remote sources counted by spawn time and CPU, up to 8 | Stage 2 with the spawn idle part of the time | `explain("Outposts ROOM")` says "N remote sources wanted: the income target asks for ..., the spawn's free time carries about ... crews"; more than two remote sources worked while the spawn stays under 70% busy | 0082 |
| Safe mode before the rampart line falls | Threat level 3, no defender mix wins in the battle model, and a line rampart next to an attacker has under 15 ticks left at its measured loss | `explain("Defense ROOM")` and a game notification: "Safe mode activated: a rampart of the line falls in about N ticks and the battle model finds nothing that kills the force first" | 0087 |
| Walls to 3 times the usual goal in peace | The room is open to every player or will be within 21 days, and storage holds 40,000 energy | `explain("Walls ROOM")` says "That is the higher goal: the room is open to every player, or will be within three weeks"; one builder raising ramparts | 0089 |
| Nubs and notches in front of the rampart line | Level 5, the line whole and its weakest rampart at four fifths of the goal, no war or enemy force | `explain("Walls ROOM")`: "In front of the line N more ramparts are planned ... M stand" | 0264 |
| Closed remote room looked at by a scout and reopened | Armed enemies seen in a room where the colony digs | `explain("Scout ROOM")`: "ROOM is closed for armed enemies; a scout is looking at ..." and then "ROOM is open again: a scout saw it and N rooms next to it clear"; the crew goes back within a few hundred ticks, not 3,000 | 0094 |
| Thrift: fewer remote sources while CPU is short | The CPU bucket under 4,000 and lower than 100 ticks before | A log line "The CPU bucket is at N and falling: thrift level 1"; `thrift()` shows the level; `explain("Outposts ROOM")` wants one source fewer; the bucket recovers and the level comes off | 0081 |
| Second room claimed from controller level 3 | A colony at level 3 with 800 spawn capacity, a free room on the account and an agreed room in reach | `explain("Expansion")` names the room; a claimer is made; watch that the home room still gets its tower and ramparts on time | 0097 |
| Guards for a young colony that cannot defend itself | Armed Invaders in a room of ours with no tower and under 550 spawn capacity, a grown colony within 4 rooms | `explain("Guard PARENT")` names the young room and the guards wanted; the young room's log says "No defenders are made here" | 0103 |
| Mixed squads: guards, ranged guards and healers chosen by the battle model | Armed Invaders or a hostile player's fighters in a room where we dig that one or two guards cannot beat | `explain("Guard ROOM")` names the mix ("2 ranged guards, 1 healer"), its cost and the expected fight; the squad gathers at home, goes in together and wins; a healer stays beside the fighters | 0140 |
| A squad set by hand | You type `squad("ROOM", guards, ranged, healers)` while enemies we may fight hold that room | `explain("Guard ROOM")` says "set by hand" with the battle model's forecast; exactly that mix is made | 0140 |
| Squad bodies cut to the fight: fewer sets, close fighters, TOUGH in front | A group in a room where we dig that the room's largest bodies would beat with much to spare | `explain("Guard ROOM")` names bodies, for example "2 close fighters (7 sets)", with the cost and "at full size" beside it; the creeps made have that many parts; the squad still wins | 0141 |
| One squad made by two colonies | A group that needs two or more creeps, in a room within three rooms of a second colony of ours with a spawn | `explain("Guard ROOM")` of the planning colony says "... of them is made by our colony X", the sister's says "this colony makes part of it"; nobody leaves before all stand; both parts are in the room within about 50 ticks of each other | 0143 |
| Fighting bodies with MOVE in front and weapons behind | Any guard, close fighter, ranged guard, healer or home defender made after note 0144 takes damage | The creep's parts read TOUGH, MOVE, then weapons; hurt, it slows down but its ATTACK, RANGED_ATTACK or HEAL parts are the last to go | 0144 |
| Fighters with HEAL parts of their own | A squad without a healer is sent against enemies that would kill or cripple part of it | `explain("Guard ROOM")` says "HEAL of its own"; those creeps end in a HEAL part, heal themselves while walking and stand whole again after the fight | 0150 |
| Squads stage, pull back after a loss, and unarmed guards come home | A squad of two or more is sent, or a guard is killed or loses its weapons in a room outside | Decisions of `Guard ROOM` read "pulls back from ... nobody fights there alone", "has no weapon left working and comes home", and the squad line says the group "has killed N of our guards and is counted ...% stronger" | 0147 |
| Part order chosen with the squad | A squad of close fighters or guards without a healer is sent against a group with ranged attack | `explain("Guard ROOM")` says "weapons on both sides of MOVE"; those creeps' bodies read TOUGH, weapons, MOVE, weapons | 0146 |
| Boosted squads for rooms outside | A colony with labs and storage holds more than 600 of a fighting compound (for example XUH2O, XKHO2, XLHO2, XGHO2 or their lower tiers) while a group stands in a room it uses that no plain squad beats, or only at more cost | `explain("Guard ROOM")` says "boosted with ..."; the squad's creeps stand at the labs before gathering, and `colony.boosts` names them meanwhile | 0145 |
| Labs loaded ahead for a squad | The siege code calls `LabBoosts.prepare` when it decides on a boosted squad (the call is not made yet) | `Memory.colonies.ROOM.prep` lists the compounds; `explain("Trade ROOM")` names them as loads "to boost a creep" before any creep asks; the squad's creeps are boosted without waiting |
