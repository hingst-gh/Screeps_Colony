import { PowerTuning } from "./PowerTuning";

// The operator powers, by the game's own numbers (PWR_... constants).
export const Pwr = {
  GENERATE_OPS: 1,
  OPERATE_SPAWN: 2,
  OPERATE_TOWER: 3,
  OPERATE_STORAGE: 4,
  OPERATE_LAB: 5,
  OPERATE_EXTENSION: 6,
  OPERATE_OBSERVER: 7,
  OPERATE_TERMINAL: 8,
  DISRUPT_SPAWN: 9,
  DISRUPT_TOWER: 10,
  DISRUPT_SOURCE: 11,
  SHIELD: 12,
  REGEN_SOURCE: 13,
  REGEN_MINERAL: 14,
  DISRUPT_TERMINAL: 15,
  OPERATE_POWER: 16,
  FORTIFY: 17,
  OPERATE_CONTROLLER: 18,
  OPERATE_FACTORY: 19,
} as const;
export type PowerName = keyof typeof Pwr;

// The creep level each level of a power asks for, and what one use costs
// in ops (the game's POWER_INFO, screeps/common constants.js).
const EARLY = [0, 2, 7, 14, 22];
const MID = [10, 11, 12, 14, 22];
const LATE = [20, 21, 22, 23, 24];
export const POWER_RULES: Record<number, { level: number[]; ops: number; cooldown: number; range?: number }> = {
  [Pwr.GENERATE_OPS]: { level: EARLY, ops: 0, cooldown: 50 },
  [Pwr.OPERATE_SPAWN]: { level: EARLY, ops: 100, cooldown: 300, range: 3 },
  [Pwr.OPERATE_TOWER]: { level: EARLY, ops: 10, cooldown: 10, range: 3 },
  [Pwr.OPERATE_STORAGE]: { level: EARLY, ops: 100, cooldown: 800, range: 3 },
  [Pwr.OPERATE_LAB]: { level: EARLY, ops: 10, cooldown: 50, range: 3 },
  [Pwr.OPERATE_EXTENSION]: { level: EARLY, ops: 2, cooldown: 50, range: 3 },
  [Pwr.OPERATE_OBSERVER]: { level: EARLY, ops: 10, cooldown: 400, range: 3 },
  [Pwr.OPERATE_TERMINAL]: { level: EARLY, ops: 100, cooldown: 500, range: 3 },
  [Pwr.DISRUPT_SPAWN]: { level: EARLY, ops: 10, cooldown: 5, range: 20 },
  [Pwr.DISRUPT_TOWER]: { level: EARLY, ops: 10, cooldown: 0, range: 50 },
  [Pwr.DISRUPT_SOURCE]: { level: EARLY, ops: 100, cooldown: 100, range: 3 },
  [Pwr.SHIELD]: { level: EARLY, ops: 0, cooldown: 20 },
  [Pwr.REGEN_SOURCE]: { level: MID, ops: 0, cooldown: 100, range: 3 },
  [Pwr.REGEN_MINERAL]: { level: MID, ops: 0, cooldown: 100, range: 3 },
  [Pwr.DISRUPT_TERMINAL]: { level: LATE, ops: 50, cooldown: 8, range: 50 },
  [Pwr.OPERATE_POWER]: { level: MID, ops: 200, cooldown: 800, range: 3 },
  [Pwr.FORTIFY]: { level: EARLY, ops: 5, cooldown: 5, range: 3 },
  [Pwr.OPERATE_CONTROLLER]: { level: LATE, ops: 200, cooldown: 800, range: 3 },
  [Pwr.OPERATE_FACTORY]: { level: EARLY, ops: 100, cooldown: 800, range: 3 },
};

// The order an operator's 25 levels are spent in, for an empire that
// wants a strong economy and a strong defence and attacks nobody. Each
// line: the power, and why it comes there.
export const UPGRADE_ORDER: Array<[PowerName, string]> = [
  ["GENERATE_OPS", "every other power is paid in ops, and this makes them"],
  ["OPERATE_EXTENSION", "fills a fifth of all extensions from storage for 2 ops: the cheapest help there is"],
  ["GENERATE_OPS", "twice the ops"],
  ["OPERATE_TOWER", "towers hit, heal and repair 10% harder while an attack lasts"],
  ["OPERATE_SPAWN", "defenders and replacements are made faster when it matters"],
  ["OPERATE_EXTENSION", "two fifths of the extensions each use"],
  ["FORTIFY", "makes the rampart under fire take no damage"],
  ["GENERATE_OPS", "four ops each use: enough to run the costly powers"],
  ["OPERATE_EXTENSION", "three fifths of the extensions each use"],
  ["OPERATE_LAB", "labs make more compound each reaction"],
  ["OPERATE_FACTORY", "gives the factory level 1, so it can make the goods that sell for far more than bars (taken once: a factory keeps its level for good)"],
  ["REGEN_SOURCE", "a source gives more energy, for no ops at all"],
  ["REGEN_SOURCE", "more energy from each source"],
  ["REGEN_SOURCE", "more energy from each source"],
  ["OPERATE_TOWER", "towers 20% harder"],
  ["REGEN_SOURCE", "more energy from each source"],
  ["GENERATE_OPS", "six ops each use"],
  ["OPERATE_EXTENSION", "four fifths of the extensions each use"],
  ["OPERATE_SPAWN", "spawning takes 70% of the time"],
  ["OPERATE_TOWER", "towers 30% harder"],
  ["OPERATE_STORAGE", "storage holds 500,000 more"],
  ["OPERATE_SPAWN", "spawning takes half the time"],
  ["REGEN_SOURCE", "a source gives 250 more energy every 15 ticks"],
  ["GENERATE_OPS", "eight ops each use"],
  ["OPERATE_EXTENSION", "all extensions filled in one use"],
];

export interface OperatorNote {
  name: string;
  level: number;
  powers: { [power: number]: number }; // power -> its level
  home?: string;
}
export interface PowerAdvice {
  act: "create" | "upgrade" | "none";
  name?: string;
  power?: PowerName;
  command?: string; // what the owner types to carry it out
  why: string;
}

// What the operator sees when it chooses a power to use this tick.
export interface OperatorFacts {
  powers: { [power: number]: { level: number; cooldown: number } };
  ops: number;
  free: number; // room left in what it carries
  threat: number; // the colony's threat level
  sources: Array<{ id: string; ticks: number }>; // ticks: how long the regeneration effect still lasts (0: none)
  towers: Array<{ id: string; ticks: number }>;
  spawns: Array<{ id: string; ticks: number; busy: boolean }>;
  backlog: number; // wishes the spawn has not filled
  fill: number; // spawn energy as a share of its capacity
  storage?: { id: string; energy: number; share: number; ticks: number }; // share: how full it is
  labs: Array<{ id: string; ticks: number; busy: boolean }>;
  rampart?: { id: string; ticks: number }; // the rampart under fire that needs it most
  powerSpawn?: { id: string; ticks: number; power: number };
  // level: the factory's own level (0: none yet). wanted: the room holds
  // what a level 1 good is made from. allowed: the owner has said this
  // factory may be given a level, which it then keeps for good.
  factory?: { id: string; ticks: number; level: number; wanted: boolean; allowed: boolean };
}
export interface OperatorChoice {
  power: number;
  target?: string;
  why: string;
}

// Which powers our own power creeps take, in which order, and which one
// an operator uses at a given moment. Sums and choices only: creating and
// upgrading a power creep spends account power levels for good, so that
// is done by the owner from the console (power/PowerConsole.ts).
export class OperatorPlan {
  // Is this order of upgrades one the game allows from an empty creep?
  // Returns the first step that is not, or nothing.
  static firstIllegal(order: PowerName[]): number | undefined {
    const have: { [power: number]: number } = {};
    for (let step = 0; step < order.length; step++) {
      const power = Pwr[order[step]];
      const now = have[power] ?? 0;
      // The creep's level before this upgrade equals the steps done.
      if (now >= 5 || step < POWER_RULES[power].level[now] || step >= 25) return step;
      have[power] = now + 1;
    }
    return undefined;
  }

  // The next power for an operator: the first step of the order it has
  // not yet taken and may take at its level.
  static nextPower(op: OperatorNote): { power: PowerName; why: string } | undefined {
    if (op.level >= 25) return undefined;
    const counted: { [power: number]: number } = {};
    for (const [name, why] of UPGRADE_ORDER) {
      const power = Pwr[name];
      counted[power] = (counted[power] ?? 0) + 1;
      const has = op.powers[power] ?? 0;
      if (counted[power] <= has) continue;
      if (has < 5 && op.level >= POWER_RULES[power].level[has]) return { power: name, why };
    }
    return undefined;
  }

  // Account levels not yet spent: each power creep costs one to create
  // and one for each of its levels.
  static unspent(gpl: number, ops: OperatorNote[]): number {
    return gpl - ops.reduce((sum, op) => sum + op.level + 1, 0);
  }

  // What to do with the next account power level.
  //   rooms: our rooms with a power spawn, best first
  static advice(gpl: number, ops: OperatorNote[], rooms: string[]): PowerAdvice {
    const free = OperatorPlan.unspent(gpl, ops);
    if (free <= 0) return { act: "none", why: gpl === 0 ? "no account power level yet: the first needs 1,000 power processed" : "every account power level is spent" };
    const create = (why: string): PowerAdvice => {
      let n = 1;
      while (ops.some((op) => op.name === `Operator${n}`)) n++;
      return { act: "create", name: `Operator${n}`, command: `powerDo("create Operator${n}")`, why };
    };
    if (ops.length === 0) return create("there is no power creep yet; an operator is the only kind there is");
    const upgrade = (op: OperatorNote): PowerAdvice | undefined => {
      const next = OperatorPlan.nextPower(op);
      return next ? { act: "upgrade", name: op.name, power: next.power, command: `powerDo("upgrade ${op.name} ${next.power}")`, why: next.why } : undefined;
    };
    const byLevel = [...ops].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    // Raise each operator to a useful level before the next is made.
    const young = byLevel.find((op) => op.level < PowerTuning.OPERATOR_SPREAD_LEVEL);
    const first = young ? upgrade(young) : undefined;
    if (first) return first;
    if (rooms.length > ops.length) return create(`${rooms.length} rooms have a power spawn and only ${ops.length} have an operator`);
    for (const op of byLevel) {
      const next = upgrade(op);
      if (next) return next;
    }
    return { act: "none", why: "every operator is at its highest level and every room with a power spawn has one" };
  }

  private static ready(facts: OperatorFacts, power: number, reserve = 0): boolean {
    const mine = facts.powers[power];
    return mine !== undefined && mine.level > 0 && mine.cooldown === 0 && facts.ops >= POWER_RULES[power].ops + reserve;
  }

  // The power to use this tick, or nothing.
  static choose(facts: OperatorFacts): OperatorChoice | undefined {
    const T = PowerTuning;
    const ready = (power: number, reserve = 0): boolean => OperatorPlan.ready(facts, power, reserve);
    const fading = (ticks: number, at: number = T.EFFECT_RENEW_TICKS): boolean => ticks <= at;
    // Ops first: nothing else works without them.
    if (ready(Pwr.GENERATE_OPS) && facts.free > 0) return { power: Pwr.GENERATE_OPS, why: "making ops" };
    if (facts.threat >= 2) {
      // Under attack every op goes to the defence.
      if (facts.rampart && ready(Pwr.FORTIFY) && fading(facts.rampart.ticks, 0)) return { power: Pwr.FORTIFY, target: facts.rampart.id, why: "shielding the rampart under fire" };
      const tower = facts.towers.find((t) => fading(t.ticks));
      if (tower && ready(Pwr.OPERATE_TOWER)) return { power: Pwr.OPERATE_TOWER, target: tower.id, why: "strengthening a tower during the attack" };
      const spawn = facts.spawns.find((s) => s.busy && fading(s.ticks));
      if (spawn && ready(Pwr.OPERATE_SPAWN)) return { power: Pwr.OPERATE_SPAWN, target: spawn.id, why: "speeding the spawn during the attack" };
      if (facts.storage && facts.fill < T.EXTENSION_FILL_BELOW && ready(Pwr.OPERATE_EXTENSION)) return { power: Pwr.OPERATE_EXTENSION, target: facts.storage.id, why: "filling the extensions during the attack" };
      return undefined;
    }
    // In peace a reserve of ops is kept for the next attack.
    const keep = facts.powers[Pwr.OPERATE_TOWER]?.level || facts.powers[Pwr.FORTIFY]?.level ? T.OPS_DEFENCE_RESERVE : 0;
    const source = facts.sources.find((s) => fading(s.ticks, T.REGEN_RENEW_TICKS));
    if (source && ready(Pwr.REGEN_SOURCE)) return { power: Pwr.REGEN_SOURCE, target: source.id, why: "making a source give more energy" };
    if (facts.storage && facts.fill < T.EXTENSION_FILL_BELOW && facts.storage.energy >= T.EXTENSION_MIN_STORAGE && ready(Pwr.OPERATE_EXTENSION, keep)) {
      return { power: Pwr.OPERATE_EXTENSION, target: facts.storage.id, why: "filling the extensions from storage" };
    }
    const spawn = facts.spawns.find((s) => s.busy && fading(s.ticks));
    if (spawn && facts.backlog >= T.SPAWN_BACKLOG && ready(Pwr.OPERATE_SPAWN, keep)) return { power: Pwr.OPERATE_SPAWN, target: spawn.id, why: `speeding the spawn: ${facts.backlog} creeps are waiting to be made` };
    if (facts.storage && facts.storage.share >= T.STORAGE_FULL_SHARE && fading(facts.storage.ticks) && ready(Pwr.OPERATE_STORAGE, keep)) {
      return { power: Pwr.OPERATE_STORAGE, target: facts.storage.id, why: "storage is nearly full: making it hold more" };
    }
    const lab = facts.labs.find((l) => l.busy && fading(l.ticks));
    if (lab && ready(Pwr.OPERATE_LAB, keep)) return { power: Pwr.OPERATE_LAB, target: lab.id, why: "making a lab produce more each reaction" };
    // The factory: only one whose level matches the power, or one with
    // no level yet that the owner has released.
    const factory = facts.factory;
    const mine = facts.powers[Pwr.OPERATE_FACTORY]?.level ?? 0;
    if (factory && factory.wanted && fading(factory.ticks) && (factory.level === mine || (factory.level === 0 && factory.allowed)) && ready(Pwr.OPERATE_FACTORY, keep)) {
      return { power: Pwr.OPERATE_FACTORY, target: factory.id, why: factory.level === 0 ? `giving the factory level ${mine}` : "keeping the factory running at its level" };
    }
    if (facts.powerSpawn && facts.powerSpawn.power > 0 && fading(facts.powerSpawn.ticks) && ready(Pwr.OPERATE_POWER, keep + T.POWER_OPS_SPARE)) {
      return { power: Pwr.OPERATE_POWER, target: facts.powerSpawn.id, why: "making the power spawn process faster" };
    }
    return undefined;
  }
}
