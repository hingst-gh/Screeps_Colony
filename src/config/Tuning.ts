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
} as const;
