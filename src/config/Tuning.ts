// Every number that tunes the bot's behaviour lives here, so changing how the
// bot behaves never means hunting through the code for a magic value.
export const Tuning = {
  // --- CPU shedding -------------------------------------------------------
  // Share of the tick's CPU limit after which a priority tier stops running.
  // "low" work stops first, "high" last. "critical" work always runs.
  CPU_SHED_LOW: 0.55,
  CPU_SHED_NORMAL: 0.75,
  CPU_SHED_HIGH: 0.95,
  // The bucket is saved-up CPU (0 to 10,000). When it is nearly empty the
  // bot gets stricter; when it is full the bot lets more optional work run.
  BUCKET_TIGHT: 1000,
  BUCKET_FULL: 9500,
  // Pixels: one is made from a full bucket (the game's price), only
  // while the bot's average CPU is under this share of its limit and no
  // recent tick went over the peak share, and not for this many ticks
  // after new code is loaded.
  PIXEL_BUCKET: 10000,
  PIXEL_MAX_AVERAGE: 0.4,
  PIXEL_MAX_PEAK: 0.8,
  PIXEL_AVERAGE_TICKS: 50,
  PIXEL_SETTLE_TICKS: 100,
  TIGHT_FACTOR: 0.7,
  FULL_BONUS: 0.15,
  // The creep runner stops handing out work this much CPU before the
  // game would stop the bot (limit plus bucket), and says so at most
  // this often.
  CPU_TICK_RESERVE: 8,
  CPU_CUT_WARN_TICKS: 100,
  // The CPU account (cpu() in the console): weight of the newest tick in
  // its averages, ticks before it says how many more colonies fit, and
  // the share of the limit that estimate keeps free.
  CPU_ACCOUNT_ALPHA: 0.01,
  CPU_ACCOUNT_SETTLE_TICKS: 100,
  CPU_KEEP_FREE: 0.2,
  // A process that has waited this many ticks past the moment it wanted to
  // run is treated as one tier more important, so nothing waits forever.
  AGING_TICKS: 50,
  // Weight of the newest sample in each process's average CPU cost.
  PROFILER_ALPHA: 0.3,
  // Each tick a process is refused, the cost it is expected to have
  // falls by this share, so one very long run cannot shut it out for
  // good: from twice the limit it is let in again after about 50 ticks
  // of an otherwise quiet tick.
  PROFILER_FADE: 0.02,

  // --- Fault handling -----------------------------------------------------
  // After this many crashes in a row a process is restarted with empty state.
  CRASH_RESTART_AFTER: 3,
  // How many recent decisions each process remembers for explain().
  DECISIONS_KEPT: 5,
  // Minimum minutes between two identical email notifications.
  NOTIFY_INTERVAL_MINUTES: 60,

  // --- Memory -------------------------------------------------------------
  // How often (ticks) memory of dead creeps is cleaned up.
  MEMORY_GC_INTERVAL: 200,
  // Bump this when the shape of Memory changes. A mismatch wipes Memory.
  SCHEMA_VERSION: 1,

  // --- Starter processes --------------------------------------------------
  // How often (ticks) the empire re-checks which rooms it owns.
  EMPIRE_ROOM_CHECK_INTERVAL: 10,

  // --- Spawning -----------------------------------------------------------
  // A spawn request nobody has renewed for this many ticks is dropped.
  SPAWN_REQUEST_TTL: 50,
  // Requests at or above this priority spawn at once with whatever energy
  // there is. Lower ones wait for a full-size body.
  SPAWN_URGENT_PRIORITY: 90,
  // ...but not forever: after this many ticks a smaller body is accepted.
  SPAWN_PATIENCE: 150,
  // A wish that is only worth making at full size lets the next wish
  // go first after waiting this long without the energy arriving.
  FULL_SIZE_PATIENCE: 30,
  // While a spawn waits for energy for its top wish, one creep from
  // further down may be made if it costs no more than this and is done
  // in this many ticks. Not when the wish that waits is an energy crew's.
  SPAWN_FILL_ENERGY: 300,
  SPAWN_FILL_TICKS: 30,
  // A replacement is ordered early enough to be built and walk to work
  // before the old creep dies (see creeps/Lifecycle.ts). This is the spare
  // time added on top, and the walk assumed for creeps that roam the room.
  REPLACE_MARGIN_TICKS: 15,
  // A replacement is ordered at most this much sooner to wait its turn
  // at a busy spawn.
  REPLACE_QUEUE_MAX_TICKS: 150,
  // How often the kept waits of creeps that are gone are dropped.
  REPLACE_WAIT_PRUNE_TICKS: 100,
  REPLACE_DEFAULT_DISTANCE: 25,
  SPAWN_PRIORITY_EMERGENCY: 100,
  SPAWN_PRIORITY_FIRST_HAULER: 90,
  SPAWN_PRIORITY_MINER: 80,
  SPAWN_PRIORITY_HAULER: 70,
  // Home haulers beyond this many that still count: after a missing
  // remote miner (52), the first hauler of a dug remote source (51)
  // and a due reserver (50.5), before builders. A dug source without a
  // hauler loses its 10 a tick for good; a third home hauler only
  // moves energy that is safe in storage. (Seen live: five home
  // haulers of 2,250 made in 520 ticks at a spawn 82% busy, while two
  // remote sources stood with full containers and 2,354 and 978 on
  // the ground, and storage fell from 13,912 to 1,438.)
  SPAWN_PRIORITY_HAULER_MORE: 50.3,
  HAULERS_BEFORE_REMOTE_MINERS: 2,
  // An enemy force has to be about this long before extra haulers are
  // made for the towers and the wall.
  HAULER_SIEGE_AFTER_TICKS: 50,
  SPAWN_PRIORITY_PIONEER: 60,
  SPAWN_PRIORITY_BUILDER: 50,
  SPAWN_PRIORITY_UPGRADER: 40,
  // The first standing upgrader, when none still counts: above a remote
  // miner whose haulers wait (52), builders (50) and reservers (49),
  // below pioneers, haulers, miners and guards.
  SPAWN_PRIORITY_FIRST_UPGRADER: 53,
  SPAWN_PRIORITY_EXCESS_UPGRADER: 30,
  SPAWN_PRIORITY_SCOUT: 57,
  // Below everything the room needs to run.
  SPAWN_PRIORITY_MINERAL: 25,
  SPAWN_PRIORITY_KEEPER: 35,
  // While creeps wait for a boost, or labs are being loaded ahead for a
  // squad: ahead of new remote crews and upgraders, behind everything a
  // room lives on. Under attack with defenders waiting at the labs, just
  // behind the defenders themselves.
  SPAWN_PRIORITY_KEEPER_BOOST: 47,
  SPAWN_PRIORITY_KEEPER_DEFENCE: 94,
  SPAWN_PRIORITY_DEPOSIT: 24,
  // Deposits: from this controller level, in highway rooms this many
  // rooms away at most, while storage holds this much energy.
  DEPOSIT_FROM_LEVEL: 6,
  DEPOSIT_RANGE: 3,
  DEPOSIT_MIN_ENERGY: 30000,
  // A deposit is left once each dig waits longer than this.
  DEPOSIT_MAX_COOLDOWN: 80,
  // Walking: ticks allowed per room, plus a margin.
  DEPOSIT_TICKS_PER_ROOM: 55,
  DEPOSIT_WALK_MARGIN: 50,
  // A trip is only made with at least this long to dig.
  DEPOSIT_MIN_WORK_TICKS: 300,
  // Energy kept in the terminal for deals and transfers, topped up in
  // steps of at least this much, and only from what storage holds above
  // its own floor.
  TERMINAL_ENERGY: 10000,
  TERMINAL_ENERGY_STEP: 2000,
  TERMINAL_MIN_RESERVE: 30000,
  // Level 8 buildings that cost 100,000 each (power spawn, nuker) are
  // only started while storage holds this much energy.
  LATE_BUILD_ENERGY: 100000,
  // Buildings of levels 6 to 8 that get a rampart over them, after the
  // spawns, towers and storage have theirs.
  RAMPART_OVER_LATE: ["terminal", "factory", "powerSpawn", "nuker"] as string[],
  // A site of one of those standing without its rampart is taken back
  // and begun again under one while less than this share is built.
  SITE_RESTART_BELOW_SHARE: 0.1,
  // The power spawn is loaded only while storage holds this much energy:
  // every unit of power processed costs 50. It is topped up when it
  // holds less than POWER_SPAWN_POWER_LOW power or POWER_SPAWN_ENERGY_LOW
  // energy.
  POWER_SPAWN_ABOVE: 100000,
  POWER_SPAWN_POWER_LOW: 20,
  POWER_SPAWN_ENERGY_LOW: 2500,
  // The nuker takes 300,000 energy and 5,000 ghodium. Energy goes in
  // only from what storage holds above NUKER_FILL_ABOVE; ghodium only
  // from what the room holds above NUKER_GHODIUM_KEEP, which the labs
  // keep for their own compounds.
  NUKER_FILL_ABOVE: 150000,
  // Safe modes kept in stock at the controller, made from 1,000 ghodium
  // each once the room has a keeper to carry it (level 6).
  SAFE_MODE_STOCK: 3,
  NUKER_GHODIUM_KEEP: 1000,
  // The factory presses a mineral into bars when the room holds more
  // than FACTORY_PRESS_ABOVE of it (bars take a fifth of the room), or
  // already above the market's keep when bars sell for FACTORY_BAR_GAIN
  // times the mineral in them. It opens bars again when labs hold less
  // than FACTORY_UNPACK_BELOW of the mineral.
  FACTORY_PRESS_ABOVE: 60000,
  FACTORY_BAR_GAIN: 1.1,
  FACTORY_UNPACK_BELOW: 1000,
  // Energy above FACTORY_BATTERY_ABOVE in storage goes into batteries
  // (a tenth of the room); they are opened again under
  // FACTORY_BATTERY_BELOW.
  FACTORY_BATTERY_ABOVE: 600000,
  FACTORY_BATTERY_BELOW: 50000,
  // A factory with a level keeps this much composite, crystal or liquid.
  FACTORY_COMMONS_KEEP: 1000,
  // What the factory made for storage is fetched once this much has
  // gathered; energy only what it holds above FACTORY_ENERGY_KEEP.
  FACTORY_CLEAR_AT: 500,
  FACTORY_ENERGY_KEEP: 5000,
  // The factory is kept stocked for this many batches of what it makes.
  FACTORY_BATCHES: 5,
  // A keeper with fewer ticks left picks nothing up, and with fewer
  // than KEEPER_SAFE_MODE_TICKS it does not set out for the controller.
  KEEPER_LAST_TICKS: 30,
  // A pile of compound by the labs smaller than this is left to fade.
  KEEPER_PILE_MIN: 30,
  KEEPER_SAFE_MODE_TICKS: 150,
  // How often the terminal looks for a buyer.
  TRADE_SELL_INTERVAL: 25,
  // The market. A price is trusted once the game's history shows this
  // many days of trade and this much traded; it is read again every
  // MARKET_GUIDE_TICKS.
  MARKET_MIN_DAYS: 5,
  MARKET_MIN_VOLUME: 1000,
  MARKET_GUIDE_TICKS: 1000,
  // Selling: to a buy order only at this share of the usual price,
  MARKET_SELL_FLOOR: 0.85,
  // or at this share while we hold fewer credits than the reserve and
  // cannot pay the fee of a sell order.
  MARKET_BOOT_FLOOR: 0.5,
  // Our own sell orders start at the usual price and drop by a step for
  // every MARKET_ASK_TICKS they stand unsold, down to the floor. The
  // game takes MARKET_ORDER_FEE of an order's value when it is placed;
  // one order's fee uses at most MARKET_FEE_SHARE of our credits.
  // The most energy a bought unit may cost to fetch through the
  // terminal. The price cap is held against the seller's price alone.
  MARKET_BUY_SEND_MAX: 1,
  MARKET_ASK: 1,
  MARKET_ASK_STEP: 0.05,
  MARKET_ASK_TICKS: 5000,
  // With other players' sell orders in sight, ours starts just under
  // the cheapest of at least MARKET_RIVAL_MIN units, never under the
  // usual price and at most this share of it. It was 1.15: live our
  // hydrogen then stood at 413.646, the cap, sold within a few ticks
  // each time, and the cheapest other seller asked 431.292 (1.2 times
  // the usual price).
  MARKET_ASK_MAX: 1.3,
  MARKET_RIVAL_MIN: 500,
  MARKET_ORDER_FEE: 0.05,
  MARKET_FEE_SHARE: 0.2,
  // What is for sale: a base mineral above MARKET_MINERAL_KEEP in the
  // room, a bar above MARKET_BAR_KEEP, finished goods entirely; at most
  // MARKET_BATCH of one kind at a time.
  MARKET_MINERAL_KEEP: 20000,
  MARKET_BAR_KEEP: 2000,
  MARKET_BATCH: 5000,
  // Buying: only base minerals a room's labs are short of (under
  // MARKET_BUY_BELOW, bought up to MARKET_BUY_TO), only at this share
  // of the usual price or less, never with credits under the reserve,
  // and one purchase uses at most MARKET_BUY_SHARE of the credits above
  // it. Looked at every MARKET_BUY_INTERVAL ticks.
  MARKET_BUY_CEILING: 1.15,
  MARKET_CREDIT_RESERVE: 10000,
  MARKET_BUY_SHARE: 0.2,
  MARKET_BUY_BELOW: 1000,
  MARKET_BUY_TO: 3000,
  MARKET_BUY_INTERVAL: 200,
  // Ops for a power creep that works in the room: bought under
  // MARKET_OPS_BELOW in storage and terminal, up to MARKET_OPS_TO.
  MARKET_OPS_BELOW: 1000,
  MARKET_OPS_TO: 2000,
  // The mineral is dug only while storage holds at least this much energy,
  MINERAL_MIN_ENERGY: 20000,
  // and until the colony holds this much of it.
  MINERAL_STOCK_MAX: 100000,
  // A mineral miner this close to dying carries home what it has.
  MINERAL_RETURN_TICKS: 120,
  SPAWN_PRIORITY_REMOTE_MINER: 46,
  // The miner for a source whose haulers are alive: without it they,
  // the reserver and the road earn nothing, so it goes before builders
  // (50) and reservers (49).
  SPAWN_PRIORITY_REMOTE_MINER_MISSING: 52,
  // The first hauler for a source that is being dug and has none left:
  // what the miner digs lies there and decays. Before builders (50)
  // and reservers (49), after the miner above.
  SPAWN_PRIORITY_REMOTE_HAULER_MISSING: 51,
  SPAWN_PRIORITY_REMOTE_HAULER: 45,
  // Above the claimer and settlers: keeping a reservation going costs
  // less than letting it lapse while a colony is founded.
  SPAWN_PRIORITY_RESERVER: 49,
  // The reserver of a room we are digging in, once less than this share
  // of the renewal margin is left: before builders (50), just under
  // the first remote hauler (51). A lapsed reservation halves a source.
  SPAWN_PRIORITY_RESERVER_DUE: 50.5,
  RESERVE_URGENT_SHARE: 0.5,
  // A new colony is worth more than any one remote source.
  SPAWN_PRIORITY_CLAIMER: 48,
  SPAWN_PRIORITY_SETTLER: 47,
  // Settlers fill up at the parent's storage when it holds at least this.
  SETTLER_LOAD_ABOVE: 2000,
  // A settler empty and without work for this many ticks in a room with
  // no spawn goes to the parent's storage for a load.
  SETTLER_IDLE_TICKS: 3,

  // --- Creep counts -------------------------------------------------------
  PIONEERS_PER_SOURCE_MAX: 3,
  // 16, not 8: a loaded 300-energy pioneer walks at half speed on plains
  // and far slower through swamp, so eight cannot carry off what four
  // miners dig (seen live: 1,900 energy lying by the sources, spawn idle).
  PIONEERS_MAX: 16,
  PIONEERS_MIN: 2,
  // In stage 1, one extra pioneer per this much energy lying unused on the
  // ground or in source containers, up to PIONEERS_MAX.
  PIONEER_PER_SPARE_ENERGY: 150,
  HAULERS_MAX: 6,
  // From this many haulers, with storage stocked, one keeps house:
  // storage to spawn, extensions and towers only.
  HOUSEKEEPER_FROM_HAULERS: 3,
  // The most its body may cost: 12 CARRY and 6 MOVE, 600 a load, 54
  // ticks to make. The spawn and extensions of a level 6 room hold
  // 2,300, four loads over a few tiles.
  HOUSEKEEPER_ENERGY: 900,
  // Spawn capacity from which haulers are built up to 16 sets instead of
  // 8 (level 6 gives 2,300), and the fewest haulers a room keeps then.
  HAULER_LARGE_FROM_CAPACITY: 2300,
  HAULERS_MIN_LARGE: 2,
  // When the carrying itself needs only one large hauler, the second is
  // this many sets of two CARRY and a MOVE instead of 16. 0 = two large.
  // Measured in three level 6 rooms over 8,000 ticks against two large:
  // 12% to 24% more energy upgraded, built and stored, and the spawn's
  // energy under half full 8.5%, 20.6% and 22.8% of ticks instead of
  // 11.5%, 28.0% and 26.2% (a 16-set hauler holds the spawn 144 ticks).
  HAULER_SMALL_SETS: 4 as number,
  // The walk from each source to the spawn and the controller is
  // measured along the real path, and measured again this often.
  HAUL_PATH_TICKS: 1500,
  // One hauler more than the estimate while at least this much energy
  // lies on the ground, somebody needs energy and no hauler is free;
  // kept for this long after it was last seen, so the count does not flap.
  HAULER_BACKLOG: 1000,
  HAULER_BACKLOG_TICKS: 500,
  // A home creep with less life than this takes no new load of energy.
  LAST_LOAD_TICKS: 50,
  // A home hauler with less life than this is given only pickups and
  // deliveries it can finish, with this margin to spare.
  HAULER_OLD_TICKS: 200,
  HAULER_LAST_MARGIN: 5,
  // A surplus hauler is taken apart only when no backlog was seen for
  // this long: a hauler's lifetime.
  HAULER_SPARE_KEEP_TICKS: 1500,
  // Haulers waiting with nothing to move are averaged over this many
  // ticks; while the average is a whole hauler, one fewer is wanted,
  // and at most one is dropped per this many ticks.
  HAULER_IDLE_TICKS: 300,
  // A backlog gives a dropped hauler back, one per this many ticks.
  HAULER_UNTRIM_TICKS: 100,
  // Haulers are sized for a round trip this much longer than the straight
  // distance, to allow for detours, loading and waiting.
  HAUL_DETOUR: 1.3,
  BUILDERS: 2,
  // Before storage stands, with sites waiting: one more builder for each
  // this much energy lying unused in the containers, up to the limit.
  // Full containers mean the miners dig for nothing.
  BUILDER_PER_SPARE: 1500,
  BUILDERS_SPARE_MAX: 5,
  // Below this spawn capacity the room is too poor for two of each.
  SMALL_ROOM_CAPACITY: 400,
  // Standard upgraders stand by the controller and are fed there. There
  // are at most as many as there are tiles in reach of both the
  // controller and its container, less this many kept free so haulers
  // can still reach the container.
  UPGRADE_SPOTS_KEPT_FREE: 1,
  // The upgrading budget is one standard upgrader, plus what it takes to
  // spend unused energy: energy in containers and storage beyond this
  // reserve (kept for the spawn and builders)...
  EXCESS_RESERVE_ENERGY: 500,
  // Once storage stands, this much more is kept in it as the colony's
  // reserve before extra upgrading spends anything: enough to rebuild
  // the creeps and refill the tower after a bad raid.
  STORAGE_RESERVE_ENERGY: 10000,
  // In quiet times the level kept back rises by this much a tick from
  // what storage held, so the reserve fills from part of the income and
  // the rest is upgraded (10,000 takes at least 10,000 ticks).
  RESERVE_FILL_PER_TICK: 1,
  // ...and it is never under this much: enough to fill the spawn's
  // extensions and the tower once.
  RESERVE_QUIET_LEAST: 2500,
  // Storage under this is filled before the upgraders' container in
  // quiet times; above it the upgraders come first.
  RESERVE_CUSHION: 500,
  // ... and so is storage under this share of the reserve kept for
  // now: the living upgraders work on what comes in beyond it, and do
  // not draw the bottom half of the reserve down.
  RESERVE_HOLD_SHARE: 0.5,
  // While only late sites (terminal, labs, ...) are open and storage is
  // under that line: the share of each window in which builders may
  // fetch energy. The rest goes to storage and the upgraders.
  LATE_SITE_BUILD_SHARE: 0.5,
  LATE_SITE_WINDOW_TICKS: 200,
  // The last part of each window in which builders that wait for a
  // late building mend and raise ramparts below their goal. One
  // 5-WORK builder at this share gives up to 225 hits a tick. A line
  // of 32 ramparts loses 96 a tick to decay and needs about 105 more
  // to go from 220,000 to 1,000,000 in the twelve days the live rooms
  // had left when this was set.
  LATE_SITE_MEND_SHARE: 0.45,
  // While the builders of a late building wait their half, the
  // upgraders' container is filled down to this share of the usual
  // storage level (below the usual level it gets nothing).
  LATE_SITE_FEED_SHARE: 0.6,
  // Labs are built once storage and terminal hold this much of
  // anything but energy (or a boost is waited for).
  LAB_START_MINERALS: 2000,
  // The defence reserve, by controller level: energy in storage that
  // ordinary work does not spend. Extra upgrading starts only above it;
  // builders and other workers stop drawing from storage at half of it
  // in peace and at a quarter of it under attack, so the rest is there
  // for the tower and for spawning defenders. It grows with the room.
  DEFENCE_RESERVE: [0, 0, 0, 0, 10000, 20000, 40000, 60000, 60000],
  // ...is to be spent within this many ticks. That gives energy per
  // tick, and so WORK parts. Standard upgraders take them first; excess
  // upgraders, which roam for their energy, take what is left over.
  EXCESS_SPEND_TICKS: 100,
  // With storage the surplus is safe where it lies, and an upgrader
  // made for it works 1,500 ticks: the surplus over the reserve is
  // spread over this many ticks instead, so a further upgrader is only
  // ordered for a surplus that pays a good part of its working life.
  // A whole working life since note 0161: spread over 500 ticks, a
  // surplus of 6,800 ordered a second 12 WORK upgrader that then took
  // 18,000, and storage went from 12,200 to 0 in 765 ticks.
  STORAGE_SPEND_TICKS: 1500,
  // The most excess upgraders at once, and the most WORK parts on one.
  // The most WORK parts on one standing upgrader below controller level
  // 8. Two of the old 15-WORK bodies in one creep.
  UPGRADER_WORK_MAX: 30,
  // What a standing upgrader may cost at level 8, where the game takes
  // 15 energy a tick: 15 WORK, one CARRY, one MOVE.
  UPGRADER_CAPPED_ENERGY: 1600,
  // A standing building of a limited kind gives way to one it blocks
  // when the gain over this many ticks is more than the new one costs.
  LIMITED_PAYBACK_TICKS: 3000,
  EXCESS_UPGRADERS_MAX: 6,
  // With a spawn too small for full-size ones, up to this many, so the
  // WORK parts come to the same (6 of 5 WORK).
  EXCESS_UPGRADERS_SMALL_MAX: 12,
  EXCESS_UPGRADER_WORK_MAX: 5,

  // --- Stages -------------------------------------------------------------
  // Spawn capacity needed for stage 2. 550 pays for a full miner (5 WORK).
  STAGE2_CAPACITY: 550,

  // --- Work ---------------------------------------------------------------
  // Below this many ticks to downgrade, saving the controller comes first.
  CONTROLLER_GUARD_TICKS: 5000,
  // The game refuses safe mode once the downgrade timer is under half
  // its full length minus 5,000 (upgrade/Downgrade.ts). The timer is
  // topped up when it comes within this many ticks of that line.
  SAFE_MODE_DOWNGRADE_MARGIN: 3000,
  // Piles smaller than this are not worth a trip.
  MIN_PICKUP: 50,
  // A partly full pioneer between two jobs stops for loose energy within
  // this many tiles, when at least this much is unclaimed and fits.
  // The spawn's books: figures are kept in periods of this many ticks,
  // and this many closed periods are remembered (about one creep life).
  LEDGER_PERIOD_TICKS: 500,
  LEDGER_PERIODS: 3,
  // Standing wishes may plan for at most this share of the spawns' time.
  // The rest is margin for emergencies, defenders and waiting for energy.
  // A remote source that would push the plan past it is not crewed.
  SPAWN_BUSY_MAX: 0.7,
  TOP_UP_RANGE: 2,
  TOP_UP_MIN: 25,
  MAX_CONSTRUCTION_SITES: 3,
  // A site this far along is finished before anything else is built.
  SITE_NEARLY_DONE_SHARE: 0.9,
  // While sites of these kinds wait, the container by the controller is
  // filled last, so builders get the energy before upgraders do.
  BUILD_BEFORE_UPGRADE: ["spawn", "tower", "extension", "storage"] as string[],
  // Road sites open at once.
  ROAD_SITES_MAX: 3,
  // A creep that cannot get beside its source for this many ticks gives up digging.
  HARVEST_BLOCKED_TICKS: 5,
  // Dig this much more than a source refills (1.2 = 20 % more), so lost
  // ticks and handovers do not leave energy in the ground.
  MINING_OVERSHOOT: 1.2,
  // At most this many miners on one source. A second is ordered only
  // while those alive dig less than the source refills, which is the
  // case in a young room, or for the moment a successor takes over.
  MINERS_PER_SOURCE_MAX: 2,
  // Stage 1: the first pioneers are made before any miner, because a
  // miner alone carries nothing. After that a miner comes before further
  // pioneers.
  SPAWN_PRIORITY_EARLY_MINER: 65,
  SPAWN_PRIORITY_EARLY_MINER_WAITING: 55,
  EARLY_MINER_AFTER_PIONEERS: 2,
  // --- Walking (src/movement) ----------------------------------------------
  // A room's cost map (roads and closed tiles) is worked out again after
  // this many ticks, or after the shorter time when a creep is held up.
  MOVE_COSTS_KEEP_TICKS: 50,
  MOVE_COSTS_RECHECK_TICKS: 10,
  // A creep that wanted to step and stayed put this many ticks in a row
  // looks for a way round the creeps in its room.
  MOVE_STUCK_TICKS: 3,
  // Behind creeps of ours that are walking too (a queue) it waits this
  // long before trying a way round.
  MOVE_JAM_TICKS: 12,
  // With no way round at all it waits this many ticks before looking again.
  MOVE_BLOCKED_REST: 5,
  // Search work allowed for one path, for each room it may touch.
  MOVE_SEARCH_OPS: 2000,
  MOVE_SEARCH_OPS_MAX: 16000,
  // A creep that has stood this many ticks on a road, in a passage, by a
  // spawn or at the room's edge steps off it; it is not asked again for
  // the second number of ticks.
  MOVE_IDLE_TICKS: 3,
  MOVE_YIELD_REST: 25,
  // What an exit tile costs a path that runs through several rooms (a
  // road tile costs 1, swamp for a loaded creep 10): enough that a path
  // touches an exit tile only to cross the border.
  MOVE_EDGE_COST: 30,
  // A fault in the walking code is logged at most this often.
  MOVE_FAULT_SAY_TICKS: 50,
  // The walking account shown by walking() starts afresh this often.
  MOVE_ACCOUNT_TICKS: 3000,
  // How often paths of creeps that have died are cleared from the heap.
  MOVE_TIDY_TICKS: 100,
  // Idle haulers wait within this many tiles of the colony's parking spot.
  PARKING_RANGE: 2,
  REPAIR_BELOW: 0.5, // containers and roads are repaired under 50 % health
  RAMPART_MIN_HITS: 10000,

  // --- Outposts: harvesting neighbouring rooms -----------------------------
  // How much income a colony aims for, counted in full sources, by stage.
  // A colony whose own room has fewer looks for sources next door. The
  // last entry applies to every later stage.
  INCOME_TARGET_SOURCES: [0, 2, 3] as readonly number[],
  // A remote source nobody has reserved refills half as much as an owned one.
  REMOTE_SOURCE_WORTH: 0.5,
  // Never more remote sources than this per colony.
  OUTPOST_SOURCES_MAX: 8,
  // For counting how many crews the spawn's free time carries: a usual
  // crew is a miner and this many haulers. And what one remote source
  // costs in CPU a tick, for the same count against the CPU limit.
  REMOTE_USUAL_HAULERS: 3,
  // One more remote source than the income target asks for is taken
  // only when the spawn's free time has carried it this long unbroken.
  REMOTE_MORE_STEADY_TICKS: 100,
  // A hauler with a WORK part leaves its way for a road site at most
  // this many tiles off, and not with less life than this left.
  REMOTE_PAVE_RANGE: 5,
  REMOTE_PAVE_LIFE_LEAST: 250,
  // A worked source that stops paying is kept this long before it is
  // given up (a miner's life): short dips do not send a crew home.
  REMOTE_UNPAID_TICKS: 1500,
  // A source's hauler count falls only after the lower figure has
  // stood this long; it rises at once.
  REMOTE_HAULERS_LOWER_TICKS: 500,
  // A standing one-CLAIM reserver's successor is ordered this much
  // earlier than its spawn time and walk ask for.
  RESERVE_STAND_MARGIN: 60,
  // A room without storage that holds this much unused energy takes on
  // no further remote source; with twice as much it winds one down
  // (its crew is not replaced), at most one per REMOTE_UNPAID_TICKS.
  REMOTE_GLUT_ENERGY: 4000,
  REMOTE_SOURCE_CPU: 0.8,
  // The owner's rule: a remote source is only used when the energy expected
  // home over its miner's life is at least this many times the cost of the
  // miner plus the haulers that bring it back.
  REMOTE_MIN_RETURN: 1.5,
  // Reserving a room already worked: the return asked while at least
  // this share of the spawns' time is unused, and the factor on the
  // bar for a room that is reserved already (so it does not flap).
  RESERVE_IDLE_SPAWN_SHARE: 0.2,
  RESERVE_MIN_RETURN_IDLE: 1.2,
  RESERVE_KEEP_FACTOR: 0.9,
  // A decision to reserve a room stands at least this long.
  RESERVE_DECISION_HOLD_TICKS: 1500,
  // A source in use is given up for one not in use only when the new
  // one's forecast return is this many times better. Its crew moves
  // over; a source whose road has been started is never given up so.
  REMOTE_SWITCH_GAIN: 1.3,
  // Which remote sources would pay is worked out afresh every so many
  // ticks, and at once when something it rests on changes (the number
  // wanted, the spawn's size, the list worked, danger in a room worked).
  // In between the last answer stands: it is the costliest sum a colony
  // makes, and what it rests on changes over hundreds of ticks.
  REMOTE_JUDGE_TICKS: 10,
  // Route searches to sources beyond the rooms next door, per tick.
  REMOTE_ROUTE_SEARCHES: 2,
  // Lines kept of why each source is or is not used.
  REMOTE_VERDICT_LINES: 24,
  // Reserving an outpost room doubles what its sources hold. It is done
  // when the extra energy is at least REMOTE_MIN_RETURN times the extra
  // cost (the reserver, the bigger miner, the extra haulers).
  // CLAIM parts on a reserver: the most the bot uses.
  RESERVER_CLAIMS_MAX: 2,
  // A new reserver is ordered when the reservation would run this low by
  // the time it arrives.
  RESERVE_RENEW_BELOW: 300,
  // Most haulers kept on one remote source.
  REMOTE_HAULERS_PER_SOURCE_MAX: 5,
  // A source's last hauler must bring this many times what it costs;
  // the margin stands for its spawn time and CPU.
  REMOTE_HAULER_MORE_RETURN: 1.2,
  // A road is wanted unless the source's ongoing return drops with it.
  // The returns with and without the road are compared rounded to this
  // many decimal places (1 = the nearest tenth).
  RETURN_DECIMALS: 1,
  // A road is only started when what is left to build is repaid by the
  // road's energy gain within this many ticks. A road with no energy gain
  // has no payback and waits too. Roads already started are not affected.
  ROAD_PAYBACK_MAX_TICKS: 100000,
  // A remote miner mends the container under it when it falls below this
  // share of its health.
  REMOTE_CONTAINER_REPAIR_BELOW: 0.9,
  // While its container is being built, a remote miner puts one load of
  // its CARRY into it at most this often (ticks). The rest of what it
  // digs falls for haulers, so the colony keeps its income meanwhile.
  REMOTE_CONTAINER_BUILD_EVERY: 50,
  // Ticks a hauler loses per trip turning around, loading and unloading.
  REMOTE_TURNAROUND_TICKS: 10,
  // A measured round trip counts between these; a small extra hauler
  // is added where at least this much a tick is left behind, and it
  // must bring its cost (with the usual return, and this much for the
  // overlap with its successor) in a life.
  REMOTE_LAP_MIN_TICKS: 20,
  REMOTE_LAP_MAX_TICKS: 600,
  REMOTE_EXTRA_HAULER_MIN: 1,
  REMOTE_EXTRA_HAULER_PLACE: 1.2,
  // A remote hauler only sets out when it has at least one round trip
  // plus this many ticks left to live, so it does not die on the way
  // and drop its load in another room.
  REMOTE_TRIP_MARGIN_TICKS: 30,
  // A remote hauler away from home turns back when its life is down to
  // the loaded walk home plus this share of it (and the margin above).
  REMOTE_RETURN_MARGIN: 0.25,
  // A remote hauler holding part of a load beside the source carries it
  // home after waiting this long.
  REMOTE_WAIT_MAX_TICKS: 100,
  // Energy lost each tick from one pile lying on the ground (the game takes
  // 1 per 1,000, rounded up). Counted once for the pile at a remote source,
  // and once more while the colony's drop-off point has no container.
  PILE_DECAY: 1,
  // A remote hauler waiting at the source leaves once it is this full.
  REMOTE_HAULER_LEAVE_AT: 0.5,
  // A remote crew that steps out of a room with Invader creeps in it
  // waits this many tiles inside the next safe room.
  REMOTE_WAIT_FROM_EDGE: 4,
  // After armed enemies are seen in an outpost, it is left alone this long.
  REMOTE_AVOID_TICKS: 500,
  // After a hostile player's armed creeps, or an attack on ours: longer,
  // because a raider may only have stepped over the border. This is
  // the fallback: a scout is sent at once to look at the room and the
  // rooms next to it, and the room reopens as soon as all are seen
  // clear (ScoutProcess, "check"). The time only runs out when no scout
  // gets through.
  REMOTE_AVOID_PLAYER_TICKS: 750,
  // A room closed again within this long of its last closure is raided
  // by someone who steps in and out: the scout then looks twice round
  // before the crew goes back.
  REMOTE_RAID_REPEAT_TICKS: 1500,
  // More remote sources than the income target asks for are looked for
  // only while those worked have brought home at least what their crews
  // cost. Judged once the books cover this many ticks and this much
  // energy spent on remote crews.
  REMOTE_PROOF_TICKS: 1500,
  REMOTE_PROOF_SPENT: 2000,
  // How long the scouts remember a room the colony dug in.
  CHECK_DUG_MEMORY: 5000,
  // A neighbouring room is looked at again when what is known is this old,
  // and what is known is not trusted at all beyond twice that.
  SCOUT_REFRESH_TICKS: 3000,
  // Rooms another player owns are looked at this many times less often.
  SCOUT_OWNED_ROOM_FACTOR: 10,
  // ...except an agreed room that a player outside the league owns: it
  // is ours once they are gone, so it is looked at this many times less
  // often than a free room, to notice soon when it falls empty.
  SCOUT_PROMISED_ROOM_FACTOR: 2,
  // Rooms a league member or ally owns: a quick look this many times
  // less often than a free room. Their towers leave our scout alone.
  SCOUT_ALLY_ROOM_FACTOR: 2,
  // A scout that has not reached its room after this many ticks, plus
  // SCOUT_LEG_PER_ROOM for each room of distance, is given another.
  SCOUT_LEG_TICKS: 150,
  SCOUT_LEG_PER_ROOM: 75,

  // --- The wide sweep -------------------------------------------------------
  // Beyond the rooms the colony has a use for, one scout walks every
  // room this many rooms out that the game lets us into, whoever owns
  // it. 50 energy for 1,500 ticks of walking: the cheapest knowledge
  // there is.
  SWEEP_RANGE: 5,
  // Each such room is looked at again when its note is this old.
  SWEEP_REFRESH_TICKS: 20000,
  // Not before this controller level, and never while the colony is
  // under threat: the first hundred ticks belong to miners.
  SWEEP_FROM_LEVEL: 2,
  // Behind miners, haulers, builders and remote crews; ahead of
  // upgraders, whose wish is rarely all met: 3 ticks of spawn time in
  // 1,500 would otherwise never come.
  SPAWN_PRIORITY_SWEEP: 44,
  // How often the colony counts the rooms still to look at when no
  // scout is waiting for one.
  SWEEP_CHECK_TICKS: 25,
  // The list of rooms within reach is worked out again this often.
  SWEEP_LIST_TICKS: 1000,
  // A note nobody has refreshed for this long is thrown away.
  INTEL_FORGET_TICKS: 150000,
  // How many changes (a room changing hands, a new level) are kept
  // for explain("Intel").
  INTEL_LOG_MAX: 40,

  // --- Observers (controller level 8) -------------------------------------
  // An observer looks at one room a tick, up to 10 rooms away, without
  // a creep and across zone walls. Ours looks at a room every
  // OBSERVE_EVERY ticks, the longest-unseen first, out to OBSERVE_RANGE:
  // 225 rooms in 2,250 ticks, for one intent in ten ticks.
  OBSERVE_RANGE: 7,
  OBSERVE_EVERY: 10,
  // A room the observer could not see (off the map) is left alone this long.
  OBSERVE_BLIND_TICKS: 50000,
  // A creep sent to a tile in another room has arrived within this range.
  TRAVEL_ARRIVE_RANGE: 3,
  // A way round through a neighbouring room (the goal tile cannot be
  // reached from where the creep came in) is given up after this long.
  TRAVEL_ROUND_TICKS: 300,
  // A guard looks this often whether its target can be walked to
  // inside the room.
  GUARD_REACH_TICKS: 20,
  // A close fighter that has not got beside its target for this long
  // looks at whether it is losing the exchange (GuardProcess.fight).
  GUARD_CHASE_TICKS: 12,
  // How often the bot notes down what it sees in rooms it does not own.
  INTEL_INTERVAL: 10,

  // --- Sharing remote sources ---------------------------------------------
  // Where another player digs at the same source, this share of what we
  // dig there is handed to their creeps as thanks for the room.
  GIFT_SHARE: 0.1,
  // A gift is handed over once this much is owed, and no more than
  // GIFT_OWED_MAX is ever owed (when nobody of theirs can take it).
  GIFT_MIN: 100,
  GIFT_OWED_MAX: 1000,

  // --- Defense ------------------------------------------------------------
  // Towers keep this much energy for fighting and never repair below it.
  TOWER_REPAIR_RESERVE: 500,
  // Towers are topped up when under this much energy.
  TOWER_REFILL_BELOW: 800,
  // Safe mode is considered when a spawn or tower is under this health share.
  SAFE_MODE_HEALTH: 0.5,
  // Safe mode also goes on when the towers cannot hold and an attacker is
  // this close to a spawn, tower or storage...
  SAFE_MODE_CORE_RANGE: 4,
  // ...or when an enemy CLAIM creep is this close to the controller
  // during an attack. One that reaches it blocks safe mode.
  SAFE_MODE_CLAIM_RANGE: 6,
  // ...or when a rampart of the line would fall within this many ticks
  // at the rate it is losing hits, and the battle model has nothing of
  // ours kill the force first. Short, so safe mode is not spent on a
  // probe: a fully boosted pair takes 100,000 hits in about 26 ticks.
  SAFE_MODE_BREACH_TICKS: 15,
  // An enemy force that stepped out of the room is counted as still
  // there for this long. Border-hoppers come back every few ticks.
  SIEGE_MEMORY_TICKS: 300,
  // Towers do not shoot a creep this close to the room's edge unless the
  // shot kills it: it steps out, is healed, and the energy is gone.
  TOWER_EDGE_MARGIN: 2,
  // At war (a player now hostile has attacked this room): ramparts are
  // raised to this many times their usual goal, before other building...
  WAR_RAMPART_FACTOR: 3,
  // In peace the walls also go to the higher goal, from energy the room
  // has to spare, once the room is open to every player or will be
  // within this many days (a novice or respawn area's walls come down
  // on a set date). Storage must hold the first amount to start and
  // the second to go on. A boosted squad is slowed only by wall hits.
  WALL_BRACE_LEAD_DAYS: 21,
  WALL_BRACE_STOCK: 40000,
  WALL_BRACE_FLOOR: 25000,
  // The schedule on which a line under its goal rises in such a room
  // (see WallPace). A room that opens on a date is to be done when
  // this share of the time until then has passed; a room already open
  // within the first number of ticks. Never a schedule shorter than
  // the second. While behind, a builder may take from storage down to
  // this share of the line under which upgrading waits.
  WALL_PACE_TIME_SHARE: 0.8,
  WALL_PACE_OPEN_TICKS: 150000,
  WALL_PACE_MIN_TICKS: 5000,
  WALL_PACE_FLOOR_SHARE: 0.5,
  // A tick's length is measured after this many ticks of one heap;
  // until then this guess in ms (shard1 ran 4.2 s a tick over the last
  // week of 2026).
  WALL_PACE_CLOCK_MIN_TICKS: 500,
  TICK_MS_GUESS: 4200,
  // ...storage keeps this much energy for defenders, towers and repairs
  // before any goes to upgrading...
  WAR_STOCK_ENERGY: 15000,
  // At war upgrading starts when storage holds this much, and stops
  // again at the stock.
  WAR_UPGRADE_ABOVE: 30000,
  // The same two lines for a room whose safe mode is running or cooling
  // down: it cannot call on another, so it keeps far more in store.
  WAR_UPGRADE_EXPOSED: [60000, 40000] as [number, number],
  // Raising walls past the usual goal starts at the stock and stops
  // when storage has sunk to this.
  WAR_STOCK_FLOOR: 12000,
  // ...and this many defenders stand ready while the walls are below
  // the war goal, where the towers did not hold before.
  // ...this many builders raise the walls (labour, not energy, was the
  // limit with two), towers are refilled whenever under TOWER_WAR_FULL...
  WAR_BUILDERS: 4,
  // Builders wanted while an enemy force is here or next door: they mend
  // the rampart under attack.
  SIEGE_BUILDERS: 6,
  // With an armed enemy in the room and this much energy a spawn, this
  // many masons (large builders) are made on top, while storage holds
  // more than WAR_STOCK_ENERGY. Three of 16 WORK mend 4,800 a tick.
  SIEGE_MASONS: 3,
  // ...and only once an armed enemy has stood within 3 tiles of a
  // rampart for this many ticks in a row. Towers kill a lone raider in
  // 11 to 29 ticks (seen live).
  MASONS_AFTER_TICKS: 30,
  SIEGE_MASON_CAPACITY: 1600,
  // Under siege, with storage below this floor, workers do not draw
  // from it and only this many builders are wanted: what is left is
  // for the tower and the defenders.
  SIEGE_STORAGE_FLOOR: 2000,
  SIEGE_BUILDERS_LOW: 2,
  // Builders follow the stock: one, plus one for each this much energy
  // in storage. Below the second number, surplus builders standing
  // empty are recycled at the spawn.
  BUILDER_PER_STORED: 2000,
  RECYCLE_BUILDERS_BELOW: 500,
  // The stock builders are counted by rises at most this much a tick
  // (2,000 takes 400 ticks), and a surplus builder is taken apart only
  // after the stock has been low for this long without a break.
  BUILDER_STOCK_RISE_PER_TICK: 5,
  RECYCLE_BUILDERS_AFTER_TICKS: 100,
  // Defenders stand in a breach (a line tile with no rampart) only while
  // the enemy in the room has no ATTACK parts and at most this many
  // RANGED_ATTACK parts.
  GAP_HOLD_MAX_RANGED: 10,
  // Under siege, loose energy this close to an enemy or to the rampart
  // line is left lying.
  LOOSE_SHUN_ENEMY: 5,
  LOOSE_SHUN_LINE: 2,
  // A fighter holding a gap trades places with the plug behind it when
  // it has this few ticks left to live.
  TRADE_BEFORE_DEATH: 3,
  // A fighter with less life than this does not take a gap over from a plug.
  RELIEF_MIN_LIFE: 50,
  // Fighters give up the line for the core when the armed enemy in the
  // room deals this many times what they do and nothing can be killed;
  // they return when that has not held for this many ticks.
  FALLBACK_RATIO: 2,
  FALLBACK_HOLD: 25,
  // Lookouts at war: how many rooms, how long a sighting of fighting
  // creeps keeps a room watched, the pause before a lost one is replaced,
  // and how near an armed creep may come before it steps back.
  LOOKOUTS_MAX: 2,
  LOOKOUT_ARM_MEMORY: 20000,
  LOOKOUT_RETRY_TICKS: 100,
  LOOKOUT_FLEE_RANGE: 5,
  // A scout that stepped back from armed creeps looks again after at
  // least this long (and at most LOOKOUT_RETRY_TICKS, or when the
  // Invaders it saw have died of age).
  CHECK_BACK_MIN_TICKS: 20,
  // The most one-MOVE creeps made to stand in breaches at one time.
  PLUGS_MAX: 6,
  // The battle model is played at most once in this many ticks for a
  // room: a fight needs its CPU.
  MODEL_REPLAY_TICKS: 50,
  TOWER_WAR_FULL: 950,
  WAR_GARRISON: 4,
  // War footing lasts this long after a player's last attack on a room
  // the bot owns.
  WAR_MEMORY_TICKS: 50000,
  // An ally named by the owner stays one through stray hostile acts;
  // this many within this many ticks ends the alliance.
  ALLY_BREAK_ACTS: 10,
  ALLY_BREAK_TICKS: 100,
  // An ally's armed group may wait in a room we own up to this many
  // offensive parts for this many ticks; more, parked longer, is told
  // to the owner (again after ALLY_PARK_REPEAT ticks).
  ALLY_PARK_PARTS: 50,
  ALLY_PARK_TICKS: 150,
  ALLY_PARK_REPEAT: 3000,
  // A room where an ally attacked our creeps is left alone this long.
  ALLY_BACKOFF_TICKS: 5000,
  // Ticks added to the time it takes to make the defenders, when
  // working out how long before the end of safe mode to order them.
  WAR_PREPARE_MARGIN: 100,
  ACTS_KEPT: 5,

  // --- Conduct toward other players (rules in src/conduct/Rules.ts) ---------
  // Ticks of peaceful presence in our rooms after which a Neutral player
  // becomes Cooperative without being named an ally.
  COOPERATIVE_AFTER_PEACE_TICKS: 2000,
  // The owner's rule: hostility takes this many times as long to fade as
  // cooperation takes to earn. One ordinary hostile act (an attack on a
  // creep) therefore lasts 3 x 2,000 = 6,000 ticks. Change either number
  // and the other time follows.
  HOSTILITY_TO_PEACE_RATIO: 3,
  // Hostility is a weight. Each hostile act adds to it and time wears it
  // away. An attack on a creep is the ordinary act; the others are
  // measured against it, so harming a building lasts twice as long.
  ACT_WEIGHT: { creep: 10, structure: 20, controller: 30, staging: 10, inferred: 5 },
  // The most weight a player can carry: five ordinary acts' worth.
  HOSTILITY_MAX_WEIGHT: 50,
  // Staging: combat creeps of a player who has not attacked, waiting in
  // one of our rooms. It counts as a hostile act when at least this many
  // of them, with at least this many different combat roles between them
  // (attack, ranged attack, healing), have each stayed within STAGING_AREA
  // tiles of one spot for STAGING_TICKS ticks. A group walking through
  // never triggers it.
  STAGING_MIN_CREEPS: 2,
  STAGING_MIN_ROLES: 2,
  STAGING_AREA: 3,
  STAGING_TICKS: 25,
  // A player who was ever hostile may keep at most this many offensive
  // parts (attack and ranged attack, all their waiting creeps together)
  // waiting in one of our rooms, even after becoming Cooperative. More
  // counts as staging.
  STAGING_PARTS_ONCE_HOSTILE: 10,
  // A large force of an unknown player. Fighting parts are ATTACK,
  // RANGED_ATTACK, HEAL, and WORK on creeps that carry nothing
  // (dismantlers), boosted parts counted for what they do. With at
  // least FORCE_MIN_PARTS of them and towers that cannot hold the force
  // alone, or with FORCE_LARGE_PARTS whatever the towers, the player is
  // hostile as soon as one of its fighting creeps is within FORCE_RANGE
  // tiles of a rampart, spawn, tower, storage or terminal of ours: near
  // enough for towers to do real damage (450 a shot at 10 tiles), and
  // before the force stands at the wall.
  FORCE_MIN_PARTS: 20,
  FORCE_LARGE_PARTS: 60,
  FORCE_RANGE: 10,
  // The owner is told about a player's armed creeps in an owned room at
  // most once per this many ticks.
  ALERT_COOLDOWN_TICKS: 5000,
  // Written on the bot's controllers so neighbours know what to expect.
  CONTROLLER_SIGN: "Managed territory. Contact me to coordinate.",

  // --- Defense: creeps ----------------------------------------------------
  // Civilians step away from a hostile armed creep this close, and stop
  // retreating once this far.
  // During a fight a tower with nothing to shoot heals our creeps down
  // to this much energy. It was the 500 of the repair reserve: towers
  // that had mended a rampart down to exactly 500 then healed nobody,
  // every hauler kept away from one shooter, and the towers were never
  // filled again (Sim Lab: one ranged creep and two healers took a
  // tower in 700 ticks beside 64,000 energy). 200 still pays 20 shots.
  TOWER_HEAL_FLOOR: 200,
  FLEE_RANGE: 5,
  // A worker stays at its work beside an armed enemy while the towers,
  // when they have nothing to shoot, can heal this many times what the
  // enemy can deal to it, and it has at least this share of its hits.
  WORK_UNDER_HEAL_MARGIN: 1,
  WORK_UNDER_HEAL_HITS: 0.5,
  FLEE_SAFE_RANGE: 8,
  // Defenders are made when towers cannot hold the room alone.
  DEFENDERS_MAX: 4,
  // With the defenders the battle model asked for all standing and no
  // enemy hurt by more than its healing for this long, one more ranged
  // defender is ordered, up to DEFENDERS_MAX for each spawn.
  DEFENDERS_MORE_AFTER_TICKS: 100,
  // Defenders nobody wants any more are taken apart at the spawn after
  // this many quiet ticks.
  DEFENDERS_STAND_DOWN_TICKS: 300,
  // Waiting sites stop holding upgraders back once the energy lying in
  // containers and on the ground covers what they still cost plus this.
  HOLD_UPGRADE_LOOSE_MARGIN: 1000,
  DEFENDERS_PER_ATTACKER: 1.5,
  SPAWN_PRIORITY_DEFENDER: 95,
  // Guards clear Invader creeps and weak Invader cores out of the rooms
  // next door. At most this many are sent against one group; a group
  // they could not beat is waited out instead.
  // A remote source goes to the colony of ours that is nearer to it. One
  // that already works it keeps it unless another is nearer by more than
  // this many tiles, so a source is not passed back and forth.
  REMOTE_SHIFT_MARGIN: 15,
  // An unfinished road holds a source for its colony only while that
  // colony is no more than this many times as far as a sister.
  // (1.5 until note 0163. Seen live: a source 95 tiles from one colony,
  // with 7,200 of road still to build, and 69 from a sister with a
  // free place stayed with the far one.)
  REMOTE_ROAD_HOLD_FACTOR: 1.25,
  // On alert (an enemy about, or at war with a player) labs are kept
  // loaded with the room's best fighting compounds, so a new defender is
  // boosted at once instead of waiting for the keeper. This much of each
  // (30 boosts one part), in at most this many labs; one output lab is
  // always left to make compounds.
  LAB_STANDBY_AMOUNT: 600,
  LAB_STANDBY_LABS: 2,
  // Room scoring: a Source Keeper room next door, and a highway within
  // this many rooms, are worth this much (a source is EXPAND_SCORE_SOURCE).
  EXPAND_SCORE_KEEPER: 4,
  EXPAND_SCORE_HIGHWAY: 2,
  EXPAND_HIGHWAY_REACH: 2,
  // A tower goes on one of this many free tiles nearest the spawn, no
  // further than this from it: the one that covers the rampart line best.
  TOWER_SPOT_CHOICES: 16,
  TOWER_SPOT_RANGE: 5,
  // Nukes: how often a quiet room looks for one on its way, and how much
  // a rampart is raised above the blast (it decays 300 every 100 ticks).
  // The margin is all that covers the building once the nuke has landed,
  // and a squad can follow it in within ticks: 200,000 was gone after 40
  // ticks of a tier 3 squad's fire. A million costs 8,000 energy more for
  // each building.
  NUKE_CHECK_TICKS: 50,
  NUKE_RAMPART_MARGIN: 1000000,
  // Creeps start walking out of the room this long before a landing (a
  // heavy creep with one MOVE part takes 15 ticks a tile) and wait this
  // long after the expected tick before going back in. The spawn starts
  // nothing new this long before they leave.
  NUKE_LEAVE_TICKS: 300,
  NUKE_RETURN_TICKS: 5,
  NUKE_SPAWN_HOLD: 150,
  GUARDS_MAX: 2,
  // A group too strong for that many gets a squad of up to this many,
  // when the squad wins and costs no more than this share of what the
  // room's sources bring in the time the Invaders have left.
  GUARD_SQUAD_MAX: 6,
  GUARD_SQUAD_WORTH: 1,
  // The battle model plays a squad's fight for at most this many ticks,
  // and at most this many mixes are played for one group.
  SQUAD_FIGHT_TICKS: 200,
  SQUAD_PLAYS_MAX: 40,
  // A squad's damage must beat all the group's healing by this factor
  // before a mix is even played.
  SQUAD_HEAL_MARGIN: 1.3,
  // A choice of squad is kept this long while the group looks the same.
  SQUAD_CHOICE_TICKS: 100,
  // Most model fights played to cut a winning squad's bodies down.
  SQUAD_TRIM_PLAYS: 16,
  // A cut-down body must still win against the group with this many
  // times the hit points seen, and this many times its fighting parts.
  SQUAD_TRIM_SAFETY: 1.5,
  SQUAD_TRIM_PARTS: 1.25,
  // Most further fights played, after a winner is found, to see whether
  // another mix is cheaper once cut down.
  SQUAD_MORE_PLAYS: 30,
  // Most TOUGH parts tried in front of a close fighter.
  SQUAD_TOUGH_MAX: 6,
  // Model fights spent on cutting a squad's bodies down again for each
  // number of HEAL parts of the fighters' own that is tried.
  SQUAD_MEND_PLAYS: 5,
  SQUAD_MEND_HEAL_MAX: 2,
  // A group of Invaders that killed a guard of ours is counted this
  // much stronger for each guard lost to it (parts and hit points), up
  // to GUARD_LOST_MAX guards, for GUARD_LOST_MEMORY ticks.
  GUARD_LOST_STEP: 0.5,
  GUARD_LOST_MAX: 3,
  GUARD_LOST_MEMORY: 1500,
  // Creeps of an incomplete squad wait in the staging room this long,
  // then come home to wait there.
  GUARD_STAGE_WAIT_TICKS: 600,
  // What a unit of a boost compound is reckoned to be worth in energy,
  // by tier (1 to 3), when a boosted squad is set against a plain one.
  SQUAD_BOOST_WORTH: [2, 4, 8],
  // A squad for a room outside only takes compounds the home room holds
  // beyond this much of each: the rest is for its own defenders.
  SQUAD_BOOST_RESERVE: 600,
  // After the labs failed a squad creep, squads from that room go
  // unboosted for this long.
  SQUAD_BOOST_RETRY_TICKS: 1500,
  // Ticks allowed for the squad's walk when that time is counted.
  GUARD_SQUAD_WALK_TICKS: 100,
  // A sister colony within this many rooms of the place makes part of
  // a squad of two or more.
  GUARD_POOL_RANGE: 3,
  // Ticks a squad creep is reckoned to need per room on its way, to
  // time two colonies' parts of a squad to arrive together.
  GUARD_POOL_ROOM_TICKS: 50,
  // A sister gets this long to make her part; after that the planning
  // colony makes the whole squad and does not ask her again for a while.
  GUARD_POOL_WAIT_TICKS: 600,
  GUARD_POOL_RETRY_TICKS: 1500,
  // A colony that cannot answer a group says so; one of ours within
  // this many rooms of the place may answer instead. The call is
  // renewed every tick and counts for this long.
  GUARD_HELP_RANGE: 2,
  GUARD_HELP_TICKS: 20,
  // Raiders of a player who has attacked us, seen in a room where we dig
  // within this many ticks, are answered with ranged guards. After that
  // long without a sighting the guards are no longer replaced.
  GUARD_RAID_MEMORY: 1500,
  // A room counts as one where we dig for this long after the last source
  // there was given up, so that raiders who drove us out are still answered.
  GUARD_DUG_MEMORY: 5000,
  // A ranged guard keeps at least this far from an enemy that can strike
  // in close combat.
  GUARD_KITE_RANGE: 3,
  // A fight is taken when the damage expected is under this share of the
  // guards' health.
  GUARD_MARGIN: 0.7,
  // Ticks a guard is shot at before it reaches its target.
  GUARD_APPROACH_TICKS: 6,
  // Above a further home hauler (70), below miners (80) and the first
  // hauler (90): an armed Invader shuts a remote room and hunts its
  // crew, and a hauler's replacement can wait a creep's making. (Seen
  // live: a guard ordered at once was started 175 ticks later, behind
  // two haulers; the miner got away with 100 of 1,000 hits.)
  SPAWN_PRIORITY_GUARD: 75,
  // Squad members waiting in one staging room count as gathered within
  // this many tiles of the first of them there.
  GUARD_GATHER_RANGE: 3,
  // How strong ramparts are kept, by controller level.
  // RULE: at levels 4 to 6 the goal is 1.75 times what it was
  // (100,000, 300,000 and 1,000,000). A room of those levels has two
  // or three towers and no boosts of its own, so time at the wall is
  // what it has. (Tested in the Sim Lab on three level 5 rooms against
  // a squad of three wreckers, five healers and a ranged creep, no
  // safe mode: the squad was inside after 73, 61 and 136 ticks at
  // 300,000, and after 210, 165 and 243 at 523,000. A checkerboard of
  // walls for the same energy gave 141, 119 and 138.)
  RAMPART_HITS: { 2: 10000, 3: 30000, 4: 175000, 5: 525000, 6: 1750000, 7: 3000000, 8: 10000000 } as Record<number, number>,
  // A rampart under this is mended before anything is built: a new one
  // starts at 1 hit point and decays within 100 ticks.
  RAMPART_URGENT_HITS: 2000,
  // In peace a rampart is raised again once it is under this share of
  // its goal. (It was 0.8: a builder raises by one load at a time, so
  // a line stood at four fifths of its goal, and the strength tested
  // was the whole goal.)
  RAMPART_KEEP_SHARE: 0.95,
  // Ramparts within this many hits of each other count as equally weak;
  // among those a builder takes the nearest.
  RAMPART_RAISE_STEP: 20000,

  // --- The rampart line ---------------------------------------------------
  // Ramparts on the tiles beside the controller from this level, once a
  // tower stands, so no enemy can stand there to block safe mode.
  CONTROLLER_RING_FROM_LEVEL: 3,
  // Leftovers of an earlier owner are looked at this often, and one is
  // removed only when walking round it costs more than this many tiles.
  LEFTOVER_CHECK_TICKS: 500,
  LEFTOVER_DETOUR: 20,
  // Another owner's building that takes a slot we need (the game counts
  // every extension in the room against our limit, whoever built it) is
  // removed once it holds no more energy than this. What it still holds
  // falls into a ruin that lasts 500 ticks, which haulers empty; more
  // than this is carried out first.
  LEFTOVER_RUIN_ENERGY: 1000,
  LEFTOVER_SLOT_CHECK_TICKS: 25,
  WALL_FROM_LEVEL: 3,
  // Below level 4 the line waits while safe mode still runs longer than
  // this: nothing can attack, and the energy raises the controller
  // instead. The line takes about 1,500 ticks to stand at level 3.
  WALL_SAFE_MODE_LEAD: 5000,
  // ...and is only built if it is no longer than this: every rampart
  // costs 300 energy to raise there and 3 more each 100 ticks to keep.
  WALL_EARLY_MAX_TILES: 40,
  // The line is drawn this many tiles out from the base, so ranged
  // attacks from outside it (range 3) reach nothing.
  // From this controller level, and once storage stands, a road is
  // laid on the tiles just behind the rampart line.
  WALL_ROAD_FROM_LEVEL: 4,
  WALL_MARGIN: 3,
  // With a league, a line that shuts the way between two sides of the
  // room is drawn again with less margin, down to this, to keep the
  // road open for them.
  WALL_MARGIN_LEAST: 1,
  // Extensions and towers the base is expected to hold in the end; the
  // line leaves room for them.
  WALL_BASE_STRUCTURES: 66,
  // A line longer than this is not built.
  WALL_MAX_TILES: 150,
  WALL_SITES_MAX: 4,
  // The line is looked at this often, and planned afresh this often.
  WALL_CHECK_TICKS: 20,
  WALL_REPLAN_TICKS: 20000,
  // Planning takes a burst of CPU; it waits for a bucket this full.
  WALL_PLAN_MIN_BUCKET: 3000,

  // --- Sources inside the ramparts (defense/SourceLine.ts) ---------------
  // So a besieged room goes on harvesting, the rampart line takes its
  // sources in: from this level, once storage stands.
  SOURCE_LINE_FROM_LEVEL: 4,
  // The most ramparts one source may add to the wall in the end, and
  // all sources together, counted against the line round the base
  // alone. A rampart costs 0.03 energy a tick to keep (300 hits lost
  // every 100 ticks) and a source brings 10, so upkeep is nothing.
  // Raising them is the price: a hundredth of the level's goal in
  // energy each, 1,000 at level 4 and 100,000 at level 8. The line
  // round the base alone is 19 to 32 tiles in our first four rooms; 15
  // in all keeps the wall from growing by more than half.
  SOURCE_LINE_EXTRA_EACH: 10,
  SOURCE_LINE_EXTRA_ALL: 15,
  // Ranged attacks carry this far: ground this near a miner or its way
  // home counts as under fire.
  SOURCE_LINE_RANGE: 3,
  // How well miners and haulers are shielded from fire over the wall:
  // "range" (no enemy within range of a miner or its way), "miner"
  // (a rampart over a miner within range; the way may be fired on) or
  // "none" (walled in and nothing more).
  // The owner chose "miner" on 2026-12-26: the same number of ramparts
  // on the line as before, and one more over each miner.
  SOURCE_LINE_SHIELD: "miner" as "range" | "miner" | "none",
  // A new line, and ramparts over miners and road tiles, are started
  // only when the line that stands is whole with its weakest rampart at
  // this share of the level's goal, storage holds this much, and no
  // war or enemy force is on.
  SOURCE_LINE_AFTER_SHARE: 0.5,
  SOURCE_LINE_MIN_STOCK: 10000,
  // Nubs in front of the line (defense/NotchPlan.ts): from this level,
  // started once the line is whole with its weakest rampart at this
  // share of the level's goal, on stretches of front at least this
  // long.
  NOTCHES: true as boolean,
  NOTCH_FROM_LEVEL: 5,
  NOTCH_AFTER_SHARE: 0.8,
  NOTCH_MIN_STRETCH: 3,
  // While true, sources are left out of the plan and no rampart of a
  // new line or over a miner is started: every room keeps the line it
  // has. Set on 2026-12-26 at the owner's word: no rampart changes until
  // the designs have been tested in the simulator against level 8
  // attackers. Set it to false to let the plan above run.
  SOURCE_LINE_HOLD: true as boolean,

  // Ally gates: ramparts of the line made public for league creeps
  // (defense/GatePlan.ts). A league creep this close to the line gets
  // the nearest gates.
  GATE_NEAR: 2,
  // One that stays beside the line longer than this is parked, and gets
  // no gate until it has moved off.
  GATE_HOLD_TICKS: 30,
  // Where the line shuts a road through the room, the way across is
  // open for this many ticks of a league creep's visit: a slow walk
  // across a room, with room to spare.
  GATE_THROUGH_TICKS: 150,
  // A gate stays this many ticks after its creep moved on.
  GATE_LINGER_TICKS: 3,
  // With no league creep in the room, a look this often.
  GATE_WATCH_TICKS: 3,
  // No gate opens under this bucket: with CPU short a tick might be
  // missed, and a gate must be shut every tick it is not needed.
  GATE_MIN_BUCKET: 2000,

  // --- Links -------------------------------------------------------------
  // A link loses 3% of what it sends. A hauler on roads costs about 0.2%
  // of what it carries per step of distance (its body, over its life, for
  // the trip there and back). So a link pays from about 15 steps.
  LINK_MIN_DISTANCE: 15,
  // Which links are built first when the level allows fewer than are
  // worth having: the saving of a link grows with the distance and with
  // the energy that goes through it each tick. A source gives 10; the
  // controller takes about this much.
  LINK_CONTROLLER_FLOW: 15,
  LINK_SOURCE_FLOW: 10,
  // The link beside storage is emptied into storage once it holds this
  // much that the controller's link will not take.
  LINK_UNLOAD_MIN: 200,
  // A link sends when it holds at least this much and the other has room for it.
  LINK_SEND_MIN: 400,

  // --- Expansion ---------------------------------------------------------
  // A colony can found another once it has this controller level and
  // spawn capacity: a claimer costs 650. It was level 4 and 1,300.
  // Played in the simulator from level 3 with a free room next door:
  // claimed at tick 700 instead of 13,500, and after 16,000 ticks the
  // two rooms had upgraded and built 393,000 energy against 300,000;
  // the parent reached level 4 about 2,500 ticks later.
  // Rooms of the account's limit the bot does not claim by itself, so
  // that the owner decides where they go. The owner's number is in
  // Memory.keepRooms (console: keepRooms(n)); this is the value without one.
  EXPAND_ROOMS_KEPT: 0,
  // A young colony held for an attack keeps the next claim waiting
  // unless the hold has lasted this long: an Invader passes (it lives
  // 1,500 ticks), a siege does not.
  EXPAND_HOLD_FREES_AFTER: 3000,
  // A young colony orders no miner for a source while its parent has
  // said within this many ticks that it sends one.
  MINER_SENT_TICKS: 50,
  EXPAND_PARENT_LEVEL: 3,
  EXPAND_PARENT_CAPACITY: 800,
  // How many rooms away from a colony a new room may be, and how far
  // scouts look while the empire has room for another colony.
  EXPAND_RANGE: 2,
  // ...and how far when the rooms to take are agreed with a league.
  EXPAND_RANGE_AGREED: 4,
  // A room the owner named (designate) may lie this far from a colony,
  // and is looked at by a scout this often until it is ours.
  EXPAND_RANGE_NAMED: 8,
  SCOUT_NAMED_TICKS: 1500,
  // A named room whose owner lets it run down: looked at more often as
  // the tick its controller goes neutral nears (a quarter of what is
  // left, never under this), and the claimer leaves so as to stand at
  // the controller this many ticks before that tick.
  SCOUT_NAMED_LEAST_TICKS: 300,
  CLAIM_WAIT_AT_CONTROLLER: 100,
  // The note that says so may be this old at most when the claimer is
  // sent: the owner may have upgraded in the meantime.
  CLAIM_VACANT_NOTE_AGE: 1000,
  // An owned room seen with no tower and no spawn within this many
  // ticks may be walked through.
  DEAD_ROOM_NOTE_AGE: 3000,
  // How long an opening that led into a closed pocket is avoided. Walls
  // of an earlier owner decay or are taken down, so it is tried again.
  POCKET_MEMORY_TICKS: 20000,
  // The search that decides whether a room's onward edge can be reached
  // gets more room than the usual 2,000 steps: one that runs out says
  // "no way", and that reads as a pocket.
  POCKET_SEARCH_OPS: 8000,
  // A traveller that has not got further than two tiles in this many
  // ticks, with another player's creep beside it, is held up by it.
  TRAVEL_BLOCKED_TICKS: 30,
  // How long the room then counts as shut for longer trips, unless one
  // of ours gets through sooner.
  WAY_BLOCKED_TICKS: 1500,
  // A remote miner or hauler that has had no source for this long, with
  // no other source lacking one like it, is taken apart at the spawn.
  // Longer than a room stays closed for an Invader or a raider.
  REMOTE_SURPLUS_TICKS: 1000,
  // Two miners on one remote source are a handover when one is about to
  // die; both with more life than this left means one is surplus.
  REMOTE_SPARE_MINER_LIFE: 400,
  EXPAND_REACH_TICKS: 50,
  // How long the choice waits for scouts to see every room in reach.
  EXPAND_SCOUT_WAIT: 3000,
  // ...and how long for rooms agreed with the league: those are the
  // few we may take at all, so each is seen before one is chosen.
  EXPAND_SCOUT_WAIT_AGREED: 20000,
  // A room with a single source is claimed only once the account owns
  // this many rooms. Before that every claim has to be a full colony.
  EXPAND_ONE_SOURCE_FROM_ROOMS: 6,
  // A room where another player's working creeps (WORK or CLAIM parts)
  // were seen within this many ticks is not claimed (about a day).
  EXPAND_OTHERS_MEMORY: 25000,
  // Outside the agreed rooms a room where a league member's worker or
  // reserver was seen stays theirs this long after the last sighting
  // (four creep lives: a crew that died and is rebuilt slowly is still
  // theirs).
  LEAGUE_WORK_MEMORY: 6000,
  // A league member's fighters seen in a room mask it this long: guards
  // posted there mean the room is in use; an army passing by is gone
  // well before.
  LEAGUE_GUARD_MEMORY: 1500,
  // Fighters count as posted once they were seen in the room this long
  // without a break; one walking through is gone sooner. A look counts
  // as unbroken when the one before it is no older than the second value.
  LEAGUE_GUARD_POSTED_TICKS: 100,
  LEAGUE_GUARD_LOOK_GAP: 50,
  // In a room the league agreed is ours, a player outside the league
  // counts as working there only this long after last being seen: one
  // creep's life. Their claim to it ended with the agreement.
  EXPAND_AGREED_OTHERS_MEMORY: 1500,
  // A young colony that was attacked gets settlers again after this
  // many quiet ticks.
  SETTLE_QUIET_TICKS: 500,
  // Notes on a room older than this are not trusted for a claim.
  EXPAND_INTEL_MAX_AGE: 6000,
  // Scoring a room: so much per source, less per room of distance beyond
  // the first, a little more for touching a colony (help is near), and
  // less for each source a colony already harvests there.
  EXPAND_SCORE_SOURCE: 20,
  EXPAND_SCORE_PER_ROOM: 4,
  EXPAND_SCORE_ADJACENT: 3,
  EXPAND_SCORE_WORKED_SOURCE: 6,
  // Each room next door that a colony of ours also has next door: the
  // two would compete for its sources.
  EXPAND_SCORE_SHARED_REMOTE: 4,
  // The bigger risk (the owner's rule): a claim that takes a remote
  // mining room from a colony which has few good ones. For each source
  // in a room next door to a colony of ours, this much comes off, and
  // more the fewer remote sources that colony would have left: with
  // EXPAND_REMOTES_PLENTY or more left it is this, with none left four
  // times this, which outweighs the room's own sources.
  EXPAND_SCORE_TAKEN_SOURCE: 6,
  EXPAND_REMOTES_PLENTY: 6,
  // A mineral none of our rooms digs yet: boosts need all seven, and
  // minerals sell for several times what energy does.
  EXPAND_SCORE_NEW_MINERAL: 12,
  // Each source in the rooms next door that nobody owns, reserves or
  // works, up to EXPAND_REMOTES_COUNTED: over half of a grown colony's
  // income is dug outside its own room.
  EXPAND_SCORE_REMOTE: 3,
  EXPAND_REMOTES_COUNTED: 4,
  // A room our terminals cannot reach: the others cannot feed it.
  EXPAND_SCORE_UNCONNECTED: 10,
  // A room within this many rooms of a room owned by a player at war
  // with us loses this much score for each room it is nearer.
  EXPAND_ENEMY_REACH: 5,
  EXPAND_SCORE_ENEMY_ROOM: 8,
  // A claim that has not succeeded after this long is given up, and the
  // room left alone for the same time.
  EXPAND_CLAIM_TIMEOUT: 3000,
  // After the game itself refuses a claim (the account may own no more
  // rooms here), nothing is tried for this long.
  EXPAND_BLOCKED_TICKS: 20000,
  // Settlers a parent keeps in a young colony until it stands on its own
  // (a spawn and stage-2 capacity).
  SETTLERS: 3,
  // A room without a spawn gets settlers by their WORK parts, not by
  // their number: three from a small parent build almost nothing
  // (seen live: 1 WORK each, 4 energy a tick on a 15,000 spawn). Enough
  // are sent to carry this many WORK parts, up to the second number.
  SETTLER_WORK_PARTS: 12,
  SETTLERS_MAX: 8,
  // Settlers leave for a room before it is ours once its claimer has
  // this share of the way behind it: they arrive soon after the claim,
  // and little is lost if the claimer never gets that far.
  SETTLERS_AHEAD_SHARE: 0.5,
  // A claimed room that waits its turn for settlers gets them anyway
  // after this long: a controller at level 1 runs down in 20,000 ticks.
  SETTLE_WAIT_MAX: 10000,
  // A spawn is placed where at least this many tiles are open all round.
  SPAWN_SPOT_CLEARANCE: 3,

  // ---- Siege (src/siege/, docs/guide/siege-plan.md). All of these are
  // starting values. ----
  // Healing in reach of the front creep must be this many times the
  // damage it takes.
  SIEGE_HEAL_MARGIN: 1.25,
  // A front creep must live through this many ticks of full damage with
  // no healing at all.
  SIEGE_UNHEALED_TICKS: 2,
  // The most healers counted for one squad.
  SIEGE_MAX_HEALERS: 8,
  // The breach may take this share of a wave's working time; beyond it
  // more waves are planned.
  SIEGE_BREACH_SHARE: 0.6,
  // Working time of a wave when nothing better is known, and the least a
  // creep must have left on arrival.
  SIEGE_WORKING_TICKS: 1000,
  // Ticks a creep needs to cross one room, for travel time.
  SIEGE_TICKS_PER_ROOM: 50,
  // The second way in is looked for at least this many tiles from the
  // first, so the defender's blockers and repairers have to walk.
  SIEGE_ALTERNATIVE_APART: 8,
  // Tower damage is counted this many times when the target can use a
  // power creep, and each spawn this many times.
  SIEGE_POWER_TOWER: 1.5,
  SIEGE_POWER_SPAWN: 5,
  // The squad withdraws when healing in reach has been below the damage
  // taken for this many ticks running.
  SIEGE_BEHIND_TICKS: 3,
  // How often the way in is judged again, and how much quicker the
  // other must be to switch (ticks there under this share of ticks here).
  SIEGE_RESCORE_TICKS: 25,
  SIEGE_SWITCH_SHARE: 0.7,
  // A wall that has not weakened for this long is given up.
  SIEGE_STUCK_TICKS: 50,
  // A front creep under this share of its health steps back, and comes
  // forward again above the second.
  // Healers and ranged fighters wait for the wreckers to lead. When the
  // wreckers have come no nearer to their tiles for this many ticks, the
  // others are in their way and go on ahead until the wreckers move.
  SIEGE_JAM_TICKS: 4,
  // How much nearer to its place a squad creep may be than the furthest
  // creep of the other kind, in tiles for each creep of the squad: a
  // squad in a passage one tile wide is a column of that length. Used
  // only after the squad has jammed once. 0 is the old rule.
  SIEGE_COLUMN_SHARE: 1,
  // A ranged fighter steps up to an unarmed creep in the open only when
  // it is this near to one of the squad.
  SIEGE_STEP_UP_RANGE: 5,
  SIEGE_SWAP_BELOW: 0.5,
  SIEGE_SWAP_BACK: 0.9,
  // Siege creeps are wished for below every other wish, so they only
  // use spawn time nothing else wants.
  SIEGE_SPAWN_PRIORITY: -10,
  // A siege is fed only while the home room's storage holds its defence
  // reserve plus this much.
  SIEGE_SPARE_ENERGY: 20000,
  // The most a siege may spend on creeps, in squads' worth of energy.
  SIEGE_BUDGET_SQUADS: 3,
  // A home room further than this many rooms from the target is not used.
  SIEGE_MAX_ROOMS: 6,
  // A plan that was refused, or a squad that withdrew, is tried again
  // after this long.
  SIEGE_RETRY_TICKS: 1500,
  // A squad that has not gathered in this long is given up.
  SIEGE_GATHER_TICKS: 1500,
  // A squad being gathered that has not grown for this long, with
  // energy to spare, is not waited for any further (a creep of 50 parts
  // takes 150 ticks to make, so two creeps' time).
  SIEGE_GATHER_STALL: 300,
  // With less than this much life to spare on its oldest creep (one
  // more creep's making time), a squad short only of wreckers goes.
  SIEGE_GATHER_LAST_CALL: 150,
  // The spot where a squad waits at home is worked out again this often
  // (buildings change).
  SIEGE_WAIT_SPOT_TICKS: 1500,
  // Life a creep must have left when the squad sets off, beyond the walk.
  SIEGE_MIN_LIFE: 600,
  // A replacement is made this many ticks before a siege creep's end,
  // beyond the walk, so the two overlap.
  SIEGE_OVERLAP_TICKS: 150,
  // Making the squad takes longer than its parts add up to, because the
  // spawn serves the economy first: counted with this factor.
  SIEGE_GATHER_SLACK: 1.25,
  // The same against the spawn time the room's own crews really leave
  // free, which is measured, so little is added.
  SIEGE_SPARE_SLACK: 1.05,
  // How much of its working time a squad's first creep may lose waiting.
  SIEGE_GATHER_SPARE: 300,
  // Draining towers: at most this many waves of healers, and how long
  // the towers may stay silent, with energy left, before it is given up.
  SIEGE_DRAIN_WAVES: 3,
  SIEGE_DRAIN_QUIET_TICKS: 100,
  // Every so many ticks of draining the towers' energy must have fallen
  // by at least this much, or they are being fed as fast as they fire.
  SIEGE_DRAIN_CHECK_TICKS: 300,
  SIEGE_DRAIN_MIN_FALL: 300,
  // Shooting a wall down from a distance, where defenders strike too
  // hard at the wall itself: at most this many ranged fighters, and the
  // wall must fall within this share of the squad's working time.
  SIEGE_SHOOT_MAX: 6,
  SIEGE_SHOOT_SHARE: 0.6,
  // Holding ground to shoot down defenders who came out: the creep they
  // hit must last this many times longer than the kill is reckoned to take.
  SIEGE_HOLD_MARGIN: 1.5,
  // Defenders met in a fight are counted at later looks for this long,
  // though none may be in sight then (about a day).
  SIEGE_MET_TICKS: 20000,
  // A drain that was given up is not tried again at that room for this
  // long (about a day), so the same healers are not spent every look.
  SIEGE_DRAIN_AGAIN_TICKS: 20000,
  // A boosted siege starts only when the home room holds the compounds
  // for this many squads: the first and one relief.
  SIEGE_BOOST_WAVES: 2,
  // War of attrition (siege/Attrition.ts). A bouncer's healing must be
  // this many times the fire it takes; the defender must spend this many
  // times what we do; this many bouncers at once; a probe that draws no
  // fire in this many passes ends it; and so does a stretch of this many
  // ticks in which the towers spend less than the minimum.
  SIEGE_ATTRITION_HEAL_MARGIN: 1.1,
  SIEGE_ATTRITION_RATIO: 1.5,
  // Walls that cost up to this many times the cheapest count as about
  // the same when the border to cross is chosen, and how many are tried.
  SIEGE_DOOR_COST_SLACK: 1.3,
  SIEGE_DOOR_CHOICES: 6,
  // How many walls, cheapest first, a squad that has come in looks
  // through for one it can walk to from where it stands.
  SIEGE_APPROACH_CHOICES: 20,
  // After a wall has fallen, a next wall up to this many tiles away is
  // gone for without judging the walk.
  // Time to close up is given only to a struck creep with at least
  // this share of its hits left; below it the ticks count toward leaving.
  SIEGE_CLOSE_HEALTH: 0.6,
  // The squad counts as settled at a wall after this many orders to
  // work at it (one per wrecker and tick): about ten ticks for three.
  SIEGE_SETTLED_WORK: 30,
  SIEGE_WALK_ON_FREE: 5,
  // A walk from the border to the first wall longer than this, under
  // towers, is made in file: nobody steps away from the creep behind.
  SIEGE_LONG_WALK: 8,
  // And the most tower fire, summed over the tiles of the shortest
  // walk from the border to a wall, for that wall to be chosen at all.
  // A narrow margin, to be moved as we learn: the longest walks of
  // sieges won in the test worlds come to about 10,400, and practice
  // sieges that lost two to four creeps on the walk passed at 15,000.
  SIEGE_APPROACH_FIRE: 11000,
  // The walk is not made when the creep the towers pick would lose
  // more than this share of the weakest body's hits on the way.
  SIEGE_WALK_ON_HITS: 0.5,
  // OFF. Widening a gap and going through it as a block. In the
  // practice match the gap was widened to two tiles as planned, but the
  // squad then walked on in a string with a healer at its head instead
  // of side by side, and lost two of nine. Until a squad can walk in
  // formation, a walk that cannot be healed in file sends it home whole.
  SIEGE_WIDEN_GAPS: false,
  // A squad that must pass a gap under fire it cannot take in file
  // breaks the wall beside the gap first, until the gap is this wide.
  SIEGE_GAP_WIDTH: 2,
  // ...and gives that up once one fight has broken this many walls (the
  // defender builds them back).
  SIEGE_WIDEN_BREAKS: 6,
  // Gathering inside a gap is given up when a creep falls below this
  // share of its hits.
  SIEGE_MUSTER_ABORT: 0.5,
  // A boosted squad tells the labs its whole need when it starts to
  // gather, and again after this many ticks (the labs hold a need for
  // 1,500 at most). Its creeps go to the labs once everything stands in
  // them, or after the second number of ticks whatever the labs say.
  // Walking as one body: no creep of a squad steps toward where the
  // squad is going unless a mate that is further from there stands
  // beside it. The last steps to a creep's own tile are free.
  SIEGE_LEASH: true,
  SIEGE_LEASH_FREE: 2,
  // Through the gap of a fallen wall: once this many creeps are through,
  // the rest wait for the ranged fighter to go first. 0 switches it off.
  SIEGE_FIGHTER_EARLY: 2,
  SIEGE_FIGHTER_EARLY_REACH: 2,
  SIEGE_FIGHTER_EARLY_TICKS: 12,
  // A boosted squad goes through a one-tile gap in a set order: wrecker,
  // healer, the rest so that a healer is next to each creep that cannot
  // heal, a healer last. A creep whose turn it is not waits, while one
  // whose turn it is stands within reach of the gap, this many ticks at
  // most in all. Off: the ranged fighter is let through early instead.
  SIEGE_GAP_ORDER: true,
  SIEGE_GAP_ORDER_REACH: 3,
  SIEGE_GAP_ORDER_TICKS: 20,
  // On the way out healers go last, and stay at the way out until every
  // creep that cannot heal has reached it.
  SIEGE_COVER_WAY_OUT: true,
  // Healers a boosted squad takes along on top of those counted for the
  // wall, where it has to walk on from the first wall to the next.
  // Leaving, a creep that cannot heal and is ahead of every healer waits
  // until one is within this many tiles. 0 switches it off.
  SIEGE_WAY_OUT_REACH: 1,
  SIEGE_WALK_SPARE_HEALERS: 2,
  // Gathering inside a gap: a tile under tower fire further than this
  // from the gap is out of reach of the healers still outside, and the
  // squad does not gather there.
  SIEGE_MUSTER_REACH: 2,
  SIEGE_LABS_RENEW: 1200,
  SIEGE_LABS_WAIT: 900,
  // Another wall than the cheapest is taken for a border only when the
  // walk from that border is this many steps shorter.
  SIEGE_DOOR_STEPS_SAVED: 10,
  SIEGE_ATTRITION_CREEPS: 2,
  SIEGE_ATTRITION_PROBE_PASSES: 8,
  SIEGE_ATTRITION_WINDOW: 500,
  SIEGE_ATTRITION_MIN_SPEND: 300,
  // Raids on a named player's outposts (siege/Raid.ts). This many
  // raiders, never more: the same rooms may be worked by others. Rooms
  // within this many of the target are looked at; a room found empty is
  // visited again after REVISIT ticks, one with stronger guards after
  // AVOID ticks, one where another player's creep hit ours after
  // ALLY_AVOID. The raiders leave a room when its guards have this share
  // of their strength.
  // A squad that pulls back heals next door and goes in again, this
  // often in one siege, if the room can still be taken with it and at
  // most this many more creeps, for which it waits this long. Its creeps
  // must have this much life left beyond the walk.
  SIEGE_REGROUPS: 1,
  SIEGE_REGROUP_EXTRA: 6,
  SIEGE_REGROUP_WAIT: 300,
  SIEGE_REGROUP_MIN_LIFE: 400,
  // Ranged fighters in one squad at most: one for each of the
  // defender's spawns, or for every two of its fighting creeps seen.
  SIEGE_MAX_RANGED: 5,
  // Ticks in which the squad's ranged fighters must be able to shoot
  // down the defender's two strongest melee creeps.
  SIEGE_SORTIE_TICKS: 12,
  // A squad's walk is taken as at least the scout's, times this: heavier
  // bodies tire on swamp, which a scout of one MOVE never does.
  SIEGE_WALK_MARGIN: 1.25,
  // Goal "claim": how often a beaten room is looked at while its
  // controller runs down, and how long a pair stays with nothing of the
  // owner's left to stop.
  SIEGE_HOLD_LOOK_TICKS: 1500,
  SIEGE_HOLD_QUIET_TICKS: 50,
  // After this many ticks in a row in which a siege's step threw an
  // error, the siege is stopped and its creeps are called home.
  SIEGE_FAULT_LIMIT: 3,
  // Joint siege: with no creep of the ally in the room for this long,
  // after some were seen there, the ally counts as having pulled out.
  // Longer than the gap between two of its waves should be.
  SIEGE_ALLY_GONE_TICKS: 200,
  // Joint siege: healers brought on top for an ally whose creeps there
  // are healed less than the towers hurt them, at most.
  SIEGE_ALLY_EXTRA_HEALERS: 2,
  // How long before anybody's nuke lands in a besieged room our creeps
  // leave it. The walk out is at most 50 tiles.
  SIEGE_NUKE_CLEAR_TICKS: 80,
  // A CLAIM creep attacks the controller of a besieged room that has a
  // safe mode in hand, where the controller can be walked up to: no
  // safe mode can start for 1,000 ticks after that.
  SIEGE_BLOCK_SAFE_MODE: true,
  // How long a complete squad waits next door for that creep.
  SIEGE_BLOCK_WAIT_TICKS: 150,
  // Whether a siege that cannot be fought at the room raids its
  // outposts meanwhile.
  SIEGE_RAID_FALLBACK: true,
  SIEGE_RAID_CREEPS: 2,
  // Creeps of a squad or pair that is no longer complete wait at most
  // this long (at home or next door) for the rest, then it is given up.
  // The same limit the guard squads use.
  SIEGE_STAGING_WAIT: 600,
  // A squad creep seen on the meeting room's border tile twice within
  // this many ticks finds the door shut by its mates; those within the
  // depth below of it then walk on until they are that deep in the room.
  SIEGE_DOOR_TICKS: 6,
  SIEGE_MEET_DEPTH: 4,
  SIEGE_RAID_RANGE: 2,
  SIEGE_RAID_REVISIT: 300,
  SIEGE_RAID_AVOID: 300,
  SIEGE_RAID_ALLY_AVOID: 5000,
  SIEGE_RAID_GUARD_SHARE: 0.8,
  // The first group waits just inside the room for its last creep at
  // most this long before it advances.
  SIEGE_FORM_UP_TICKS: 40,
  // Forming up inside (siege/FormUp.ts): nobody stands nearer than this
  // to the tile the squad crossed at, so the next creep always finds a
  // free tile to step onto; and the ground searched for standing tiles
  // reaches this many steps from the crossing.
  SIEGE_FORM_UP_DOOR: 3,
  SIEGE_FORM_UP_REACH: 15,
  // The stop rule's allowance for a squad out of shape: while healers
  // within this range of the struck creep would cover the damage if
  // they stood beside it, the creep falls back to them and the ticks
  // are not counted, for at most this many ticks in one spell. Ten
  // tiles: a creep that strayed that far is called back, not given up.
  // A squad may take this many times the estimated walk (plus the
  // regroup wait) to meet next door; after that the way counts as shut.
  // After this many squads in a row that never met, no more are made.
  SIEGE_MARCH_FACTOR: 4,
  SIEGE_UNMET_LIMIT: 2,
  SIEGE_CLOSE_RANGE: 10,
  SIEGE_CLOSE_TICKS: 8,
  // Nukes. The squad for a room with a nuke of ours in flight is made
  // this many ticks (plus the walk) before the landing, and waits next
  // door until it has landed. From this much stored energy the defender
  // can raise ramparts against the nuke during its flight.
  SIEGE_NUKE_LEAD_TICKS: 700,
  SIEGE_NUKE_RAISE_ENERGY: 200000,
  // Labs (controller level 6). They make boost compounds from the
  // minerals the rooms dig, in this order, each until the room holds
  // LAB_GOAL_AMOUNT of it; lower tiers are made on the way. Healing and
  // armour first (defence), then repair, ranged, dismantling and moves.
  LAB_GOALS: ["G", "XLHO2", "XGHO2", "XLH2O", "XKHO2", "XUH2O", "XZH2O", "XZHO2", "LHO2", "GHO2", "LH2O", "KHO2", "UH2O", "ZH2O", "ZHO2", "LO", "GO", "LH", "KO", "UH", "ZH", "ZO", "XGH2O", "GH2O", "GH"] as string[],
  LAB_GOAL_AMOUNT: 3000,
  // A reaction is started only when the room holds this much of both
  // reagents; a feeder under LAB_FEEDER_LOW is topped up to LAB_BATCH;
  // an output lab is emptied at LAB_UNLOAD_AT.
  LAB_MIN_REAGENT: 100,
  LAB_FEEDER_LOW: 100,
  LAB_BATCH: 1000,
  LAB_UNLOAD_AT: 1000,
  LAB_REPLAN_TICKS: 500,
  // The lab block stands within this many tiles of storage.
  LAB_BLOCK_RANGE: 8,
  // A creep's request for a boost holds labs back from reactions. It is
  // given up after this many ticks: that is the most other work waits.
  LAB_BOOST_HOLD_TICKS: 300,
  // Compounds loaded ahead for a squad (LabBoosts.prepare) are held at
  // most this long past the asking, should the squad never come.
  LAB_PREPARE_HOLD_TICKS: 1500,
  // A creep with fewer ticks left than this is not worth unboosting.
  LAB_UNBOOST_LAST_TICKS: 20,
  // Sharing between our own rooms by terminal (ShareProcess).
  SHARE_INTERVAL: 100,
  SHARE_MINERALS: ["H", "O", "U", "L", "K", "Z", "X"] as string[],
  SHARE_MINERAL_WANT: 3000,
  SHARE_MINERAL_KEEP: 6000,
  SHARE_MINERAL_KEEP_NO_LABS: 1000,
  SHARE_MINERAL_BATCH: 3000,
  SHARE_ENERGY_LOW: 20000,
  SHARE_ENERGY_HIGH: 150000,
  SHARE_ENERGY_BATCH: 10000,
  // A factory with a level is stocked by our other rooms for this many
  // batches of each part its level's recipes need.
  SHARE_GOODS_BATCHES: 5,
  // A level 8 room holding more than SHARE_FEED_ABOVE energy feeds a
  // room below level 8 that holds less than SHARE_FEED_BELOW.
  SHARE_FEED_ABOVE: 300000,
  SHARE_FEED_BELOW: 300000,
  SHARE_FEED_BATCH: 20000,
  // Boost compounds: a room with a lab wants this much of each (1,500
  // boosts one 50-part creep), twice that under attack; a room gives
  // what it holds above SHARE_COMPOUND_KEEP, and down to the want for a
  // room under attack.
  SHARE_COMPOUND_WANT: 1500,
  SHARE_COMPOUND_KEEP: 3000,
  SHARE_COMPOUND_BATCH: 1500,
  // A standard upgrader younger than this is boosted when the room
  // holds the compound; an older one is not worth it.
  UPGRADE_BOOST_MIN_LIFE: 1300,
  // Ticks a hauler takes to load the link beside storage again after
  // it has sent, for working out what a pair of links can deliver.
  LINK_LOAD_TICKS: 2,
  // A boosted upgrader sets out for the labs to hand the boost back
  // when its life left is twice the distance plus this many ticks.
  UPGRADE_UNBOOST_MARGIN: 40,
  // An order that could not be sent within this many ticks is dropped.
  SHARE_ORDER_TICKS: 1000,
  // A room's own defenders are boosted while it is under attack, if
  // they are fresh enough, and go without if the labs take longer.
  DEFENDER_BOOST_MIN_LIFE: 1000,
  DEFENDER_BOOST_TICKS: 80,
  // --- Source Keeper rooms (keepers/KeeperPlan.ts) --------------------------
  // Ticks a hunter is shot at while it walks up to a keeper.
  KEEPER_APPROACH_TICKS: 2,
  // A fight that is not over by then is counted as lost.
  KEEPER_DUEL_MAX_TICKS: 150,
  // The fewest hits a hunter may be left with in a fight it is built
  // for: room for an Invader's shot or a second keeper's reach.
  KEEPER_HITS_MARGIN: 1000,
  // Ticks to walk from one lair to the next, as planned for.
  KEEPER_WALK_TICKS: 30,
  // Ticks a miner needs to walk clear of a keeper, and to walk back.
  KEEPER_STEP_AWAY_TICKS: 8,
  // Workers keep this many tiles from a keeper, its lair and its source:
  // it shoots 3 tiles and walks up to 5 from lair to source.
  KEEPER_CLEAR_RANGE: 5,
  KEEPER_CLEAR_MARGIN_TICKS: 4,
  // The share of the time a keeper room is worked: Invader groups there
  // are strong, and the crews wait at home until they are gone.
  KEEPER_RAID_UPTIME: 0.8,
  // Against an Invader group too strong for one hunter, at most this
  // many go together, and only with this much energy in storage.
  KEEPER_SORTIE_MAX: 3,
  KEEPER_SORTIE_MIN_ENERGY: 30000,
  // Once keeper rooms have been worked this many ticks, the share lost
  // to raids is taken from the count instead, within these bounds.
  KEEPER_RAID_MEASURE_TICKS: 20000,
  KEEPER_RAID_UPTIME_MIN: 0.5,
  KEEPER_RAID_UPTIME_MAX: 0.98,
  // A keeper room given up counts as raided for this long while it is unsafe.
  KEEPER_RAID_MEMORY_TICKS: 1500,
  // In a pair of hunters each one keeps at least this share of its hits
  // through a fight (or KEEPER_HITS_MARGIN, if that is less).
  KEEPER_PAIR_MARGIN: 0.5,
  // A pair starts a fight with a fresh keeper when both have this share
  // of their hits, and one of them leaves a fight below the other share.
  KEEPER_PAIR_READY: 0.9,
  KEEPER_PAIR_FLEE: 0.3,
  // Ticks a hunter spends closing in on Invader creeps before its shots count.
  KEEPER_RAID_APPROACH_TICKS: 10,
  // Ticks a hunter waits in a keeper room that went off the list of
  // worked rooms (a raid does that) for it to come back.
  KEEPER_RELIST_WAIT_TICKS: 100,
  // The mineral in a keeper room is dug when one miner brings home at
  // least this many loads in its life.
  KEEPER_MINERAL_MIN_LOADS: 2,
  // A keeper room is judged with a hunter able to keep this many lairs
  // clear: its three sources. The mineral's lair is left alone.
  KEEPER_LAIRS_PLANNED: 3,
  // A hunter is ordered just ahead of the remote miners it makes room for.
  SPAWN_PRIORITY_HUNTER: 47,
  // Ticks added to the time a hunter's successor is ordered ahead.
  KEEPER_HUNTER_LEAD_EXTRA: 100,
  // What a tile within a keeper's reach costs a working creep's route
  // (open ground is 1 or 2, swamp 5 or 10), and how long before a keeper
  // appears the tiles round its lair and source start to cost that.
  KEEPER_REACH_COST: 30,
  // What the tiles round a lair and its source cost at other times.
  KEEPER_ZONE_COST: 10,
  KEEPER_PATH_LEAD_TICKS: 25,
  // Power. Banks in the highway rooms are broken by pairs of an attacker
  // and a healer; the power is carried home and the power spawn turns it
  // into account power level, one power and 50 energy at a time.
  // Processing runs while storage holds at least this much energy.
  POWER_PROCESS_MIN_ENERGY: 150000,
  // Banks are worked from this controller level, while storage holds this
  // much energy, and while the room holds less power than the stock cap.
  POWER_BANK_FROM_LEVEL: 8,
  POWER_BANK_MIN_ENERGY: 200000,
  POWER_STOCK_MAX: 12000,
  // A bank is worth it when all its creeps cost at most this much energy
  // for each power brought home.
  POWER_BANK_MAX_ENERGY_PER_POWER: 15,
  // At most this many pairs hit one bank at a time.
  POWER_BANK_MAX_PAIRS: 3,
  // Walking: ticks allowed per room, plus a margin.
  POWER_BANK_TICKS_PER_ROOM: 55,
  POWER_BANK_WALK_MARGIN: 50,
  // Ticks to make one pair, and what a pair loses waiting for each other.
  POWER_BANK_PAIR_SPAWN_TICKS: 300,
  POWER_BANK_PAIR_WAIT: 150,
  // The bank must be expected to break this long before it decays.
  POWER_BANK_DECAY_MARGIN: 200,
  // Ticks to make one carrier, and slack on their arrival.
  POWER_BANK_HAULER_SPAWN_TICKS: 150,
  POWER_BANK_HAULER_MARGIN: 100,
  // An attacker hits only while it has this share of its hits.
  POWER_BANK_ATTACK_HEALTH: 0.6,
    SPAWN_PRIORITY_BANK: 23,

  // --- Invader strongholds (strongholds/StrongholdPlan.ts) ------------------
  // All starting values from reasoning and a model; none seen live yet.
  // A stronghold is looked at when it stands within this many rooms.
  STRONGHOLD_RANGE: 4,
  // An attack is made only when what it brings (loot, and the income of
  // a keeper room it frees) is at least this many times what it costs.
  STRONGHOLD_MIN_RETURN: 1.5,
  // What loot is worth, in energy for each of the game's loot points.
  // From the shard1 market on 2026-12-26 (energy about 140 a unit):
  // container goods (bars, battery, composite, crystal, liquid) came to
  // 0.6 to 10 energy a point, taken at 3; the core's factory goods to
  // 0.4 to 2 on a thin market, taken at 1. Without a terminal nothing
  // can be sold yet, and loot counts at this share of that.
  STRONGHOLD_CONTAINER_POINT_VALUE: 3,
  STRONGHOLD_CORE_POINT_VALUE: 1,
  STRONGHOLD_NO_TERMINAL_SHARE: 0.5,
  // One unit of a boost compound, in energy (2,900 to 11,000 credits
  // against 140 for energy on that day; the dear one is for TOUGH).
  STRONGHOLD_COMPOUND_VALUE: 40,
  // Towers are counted as firing every tick with this much on top, and
  // healing has to cover that again by the siege margin.
  STRONGHOLD_FIRE_MARGIN: 1.1,
  // Shooters in the row, at most; healers beside each one, at most.
  STRONGHOLD_MAX_SHOOTERS: 3,
  // Ticks of a squad's life kept spare beyond walking and being made.
  STRONGHOLD_SPARE_TICKS: 100,
  // Storage must hold the defence reserve and the squad's cost and this.
  STRONGHOLD_SPARE_ENERGY: 20000,
  // From this controller level (a terminal to sell loot, labs for boosts).
  STRONGHOLD_FROM_LEVEL: 6,
  // The squad pulls back when its target is under this share of its hits
  // and returns when all are above the second.
  STRONGHOLD_RETREAT_BELOW: 0.5,
  STRONGHOLD_RETURN_ABOVE: 0.95,
  // After a squad pulled back this often, or lost a creep, the attack is
  // called off and not tried again on this stronghold.
  STRONGHOLD_MAX_RETREATS: 3,
  // Hunters and miners stay in a keeper room while a stronghold there is
  // still deploying, and leave this many ticks before its towers appear.
  STRONGHOLD_DEPLOY_LEAVE_TICKS: 150,
  // Below every other wish, like siege creeps.
  SPAWN_PRIORITY_STRONGHOLD: -9,
} as const;
