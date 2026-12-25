// Numbers for power creeps (operators). Kept apart from config/Tuning.ts
// so the power work does not collide with everything else edited there.
export const PowerTuning = {
  // The first operator is raised to this level before a second is made
  // for another room: below it an operator makes too few ops to matter.
  OPERATOR_SPREAD_LEVEL: 8,
  // An operator walks to the power spawn to renew its life below this.
  OPERATOR_RENEW_AT: 600,
  // Ops kept back in peace for the towers and ramparts when an attack comes.
  OPS_DEFENCE_RESERVE: 100,
  // Ops an operator carries at most; the rest goes into storage.
  OPS_CARRY_MAX: 600,
  // And below this it fetches more from storage, this many at a time.
  OPS_CARRY_MIN: 150,
  OPS_FETCH: 300,
  // OPERATE_EXTENSION: used when the spawn energy is under this share
  // and storage holds at least this much energy.
  EXTENSION_FILL_BELOW: 0.5,
  EXTENSION_MIN_STORAGE: 10000,
  // OPERATE_SPAWN in peace: only with this many wishes waiting.
  SPAWN_BACKLOG: 3,
  // OPERATE_STORAGE: used when storage is this full.
  STORAGE_FULL_SHARE: 0.95,
  // OPERATE_POWER costs 200 ops: only with this many beyond the reserve.
  POWER_OPS_SPARE: 300,
  // An effect is renewed when it has this many ticks left or fewer.
  EFFECT_RENEW_TICKS: 20,
  // REGEN_SOURCE is renewed earlier: the operator has to walk there.
  REGEN_RENEW_TICKS: 40,
} as const;
