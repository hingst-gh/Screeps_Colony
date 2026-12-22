# Change 2: the core colony

## What this adds

The bot now runs a room. This is the first build meant to go live.

- **Stages.** A colony is in stage 1 (Bootstrap) until it has controller
  level 2 and 5 extensions, then stage 2 (Foundation).
- **Stage 1.** Pioneers dig, fill the spawn, build and upgrade.
- **Stage 2.** One miner per source parked on a container. Haulers carry
  energy to the spawn, extensions, towers and a container beside the
  controller. Upgraders work from that container. Builders appear only
  while there is something to build.
- **Building.** Source containers, a controller container, extensions and
  towers are placed automatically, three extension or tower sites at a time.
- **Defense.** Towers shoot only who the conduct rules allow, heal your
  creeps, and repair from energy above a fighting reserve. Safe mode is a
  last resort.
- **Conduct, minimal version.** A player is fired on only after attacking
  your creeps, structures or controller, and for 1,500 ticks after their
  latest act. Invaders are always fired on.
- **Takeover.** On first run the old bot's Memory is wiped. Its creeps are
  kept and given roles by their bodies. Its structures and construction
  sites are used as they stand.
- **Recovery.** If every creep that can carry energy is gone, the spawn
  makes a pioneer from whatever energy it has.
- **New console commands.** `why(creep)`, `stages()`, `players()`,
  `forgive(name)`.

## Why it is built this way

- **Processes decide, the creep runner does.** Decisions can be skipped on
  a tight tick without creeps freezing, and every creep can say who gave
  it its task and why.
- **Processes talk through notes, not calls.** Each leaves spawn wishes
  and reads the stage from the colony's memory. Any one of them can crash
  or be skipped without taking the others down, and a colony needs
  nothing outside its own branch.
- **Standing wishes instead of a queue.** "Keep 2 haulers alive" stays
  true however many die; a queue of one-off orders would need repair
  after every loss.
- **Decisions are plain functions.** What to spawn, where to deliver,
  where to build, whom to shoot and what counts as hostile are each a
  small function tested on its own.
- **One gate for violence.** Towers and safe mode ask `Conduct`. Nothing
  else can make a player a target, so your rule cannot be bypassed by a
  later feature.
- **A container by the controller.** In testing, upgraders walking to the
  sources turned 3 energy a tick into progress out of 20 dug. Delivering
  to the controller and using a WORK-heavy upgrader raised that to 13.

## How it was checked

99 automated tests, all passing. There is no private server, so I wrote a
small simulator of one room (terrain, sources, spawn, construction, creeps)
and ran the whole bot in it:

- From a bare spawn it reaches stage 2 and is running on 2 miners, haulers
  and upgraders within 6,000 ticks, with no process ever crashing.
- Once established it turns more than 8 of the 20 energy a tick it digs
  into controller progress, and reaches controller level 3.
- It continues correctly after a global reset in the middle.
- Taking over a room with the old bot's Memory and creeps: Memory wiped,
  creeps adopted and working within 30 ticks, existing extensions counted.
- With every creep deleted and the spawn empty, it restarts and is back on
  miners and haulers within 3,300 ticks.
- An armed stranger standing in the room for 20 ticks is not fired on.
  After one logged attack on the spawn the tower fires and you get one
  email. `forgive` stops the firing.
- Safe mode triggers only with an attacker present and the spawn under
  half health.

**What this does not prove.** The simulator's movement is simplified: one
tile a tick, no collisions, no fatigue, no swamps. Real timings will be
slower, and traffic jams are untested. It has not run on the live server.
The first live hours should be watched; rolling back is one command.

## Fitted to the live room before go-live

A reading of the live room before the switch (controller level 1, one
source, 19 haulers, 1 miner, 3 small workers, and container and road sites
left by the old bot) showed three things the first version would have done
badly there. All three are fixed, and a simulated copy of that room is now
one of the tests.

- **Upgrade before building at level 1.** Pioneers would have built the old
  container and road sites (over 10,000 energy) before upgrading. Level 2
  costs only 200 energy and is what allows extensions, so at level 1 they
  now only fill the spawn and upgrade.
- **Old sites no longer block new ones.** The limit of three open sites
  counted every site in the room, so the old bot's five would have stopped
  any extension being placed. The limit now counts only extension and tower
  sites. Planning also runs at once when the controller gains a level.
- **Surplus haulers no longer hoard or crowd.** Haulers used to collect any
  loose energy even with nowhere to deliver it, which would have left 18 of
  them holding full loads beside the only source. They now collect only
  what recipients still need, which leaves the piles for pioneers, and
  haulers with nothing to move walk to a waiting area away from the source,
  spawn and controller. `explain("Hauling W24S27")` says how many wait and where.

In the simulated copy the room reaches level 2 within 400 ticks and stage 2
(5 extensions built) within 4,000. The surplus haulers are not put to other
use; they wait until they die of age.

## Things you may want changed later

- Creep counts and spawn priorities are first guesses: `Tuning.ts`.
- Towers hold fire on armed strangers until attacked (your rule). If the
  first shot costs too much, the alternative is to fire on armed creeps
  that come within a few tiles of the spawn.
- No roads yet. Roads halve hauler cost and are the obvious next
  efficiency gain inside a room.
- See "Known limits" in [how-it-works.md](../how-it-works.md).

## What comes next

Change 3, conduct and defense in full: cooperative players and gifts,
territory rules, inferred acts, ramparts, defender creeps, fleeing, and
empire-level safe mode. Then change 4, growth: storage and roads, outposts,
more rooms, Source Keeper rooms.
