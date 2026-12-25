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
  // Power banks. The highway rooms in reach are looked at by the observer
  // this often while the room is ready to work a bank (a bank lasts 5,000
  // ticks, and one found late needs more creeps or is lost).
  BANK_LOOK_TICKS: 400,
  // A crew is only sent on a note this fresh, when an observer can look.
  BANK_NOTE_FRESH_TICKS: 50,
  // Banks are looked for this often, and a bank being worked is looked
  // at this often while none of our creeps is there.
  BANK_CHOOSE_TICKS: 20,
  BANK_WATCH_TICKS: 25,
  // The power spawn rests while the CPU bucket is under this: processing
  // is the first thing the colony can do without.
  PROCESS_MIN_BUCKET: 2000,
  // Rivals near a bank. Another player's room of this level or more
  // within this many rooms of the bank could break it too: each such
  // room lowers the price we will pay by this share, since the trip may
  // be wasted. League rooms count the same: we yield to their crews.
  BANK_RIVAL_RANGE: 2,
  BANK_RIVAL_MIN_LEVEL: 7,
  BANK_RIVAL_PRICE: 0.25,
  // A bank within this many rooms of a room owned by a player who has
  // attacked us is left alone.
  BANK_ENEMY_RANGE: 3,
  // Under attack an operator keeps this many tiles from armed enemies.
  OPERATOR_SAFE_RANGE: 4,
  // OPERATE_FACTORY is kept on while the room holds this many of a good
  // that a level 1 good is made from.
  FACTORY_INPUT_MIN: 100,
  FACTORY_INPUTS: ["wire", "cell", "alloy", "condensate"] as string[],
} as const;
