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
  TIGHT_FACTOR: 0.7,
  FULL_BONUS: 0.15,
  // A process that has waited this many ticks past the moment it wanted to
  // run is treated as one tier more important, so nothing waits forever.
  AGING_TICKS: 50,
  // Weight of the newest sample in each process's average CPU cost.
  PROFILER_ALPHA: 0.3,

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
  // A creep with fewer ticks left than this no longer counts as alive, so
  // its replacement is spawned before it dies.
  REPLACE_BEFORE_DEATH: 80,
  SPAWN_PRIORITY_EMERGENCY: 100,
  SPAWN_PRIORITY_FIRST_HAULER: 90,
  SPAWN_PRIORITY_MINER: 80,
  SPAWN_PRIORITY_HAULER: 70,
  SPAWN_PRIORITY_PIONEER: 60,
  SPAWN_PRIORITY_BUILDER: 50,
  SPAWN_PRIORITY_UPGRADER: 40,

  // --- Creep counts -------------------------------------------------------
  PIONEERS_PER_SOURCE_MAX: 3,
  PIONEERS_MAX: 8,
  HAULERS_MAX: 6,
  // Haulers are sized for a round trip this much longer than the straight
  // distance, to allow for detours, loading and waiting.
  HAUL_DETOUR: 1.3,
  BUILDERS: 2,
  // Below this spawn capacity the room is too poor for two of each.
  SMALL_ROOM_CAPACITY: 400,
  UPGRADERS_MAX: 4,
  // One extra upgrader per this much energy sitting unused in containers.
  UPGRADER_PER_SPARE_ENERGY: 1500,

  // --- Stages -------------------------------------------------------------
  // Spawn capacity needed for stage 2. 550 pays for a full miner (5 WORK).
  STAGE2_CAPACITY: 550,

  // --- Work ---------------------------------------------------------------
  // Below this many ticks to downgrade, saving the controller comes first.
  CONTROLLER_GUARD_TICKS: 5000,
  // Piles smaller than this are not worth a trip.
  MIN_PICKUP: 50,
  MAX_CONSTRUCTION_SITES: 3,
  // A creep that cannot get beside its source for this many ticks gives up digging.
  HARVEST_BLOCKED_TICKS: 5,
  // A source with this few digging spots gets a dedicated miner even in
  // stage 1: one creep with several WORK parts out-digs pioneers taking turns.
  CRAMPED_SOURCE_SPOTS: 2,
  SPAWN_PRIORITY_EARLY_MINER: 55,
  // Idle haulers wait within this many tiles of the colony's parking spot.
  PARKING_RANGE: 2,
  REPAIR_BELOW: 0.5, // containers and roads are repaired under 50 % health
  RAMPART_MIN_HITS: 10000,

  // --- Defense ------------------------------------------------------------
  // Towers keep this much energy for fighting and never repair below it.
  TOWER_REPAIR_RESERVE: 500,
  // Towers are topped up when under this much energy.
  TOWER_REFILL_BELOW: 800,
  // Safe mode is considered when a spawn or tower is under this health share.
  SAFE_MODE_HEALTH: 0.5,
  // How long (ticks) a player stays hostile after their latest hostile act.
  // 1,500 is one creep lifetime.
  HOSTILE_TICKS: 1500,
  ACTS_KEPT: 5,
} as const;
