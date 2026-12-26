import { Tuning } from "../config/Tuning";
import { Arsenal, SiegeBody, Tier } from "../siege/Arsenal";
import { SiegeBoosts } from "../siege/SiegeBoosts";
import { Offset, StrongholdKind, StrongholdRules } from "./StrongholdRules";

const LIFE = 1500; // a creep's life
const SPAWN_TICKS = 3; // per body part
const SIDES: ReadonlyArray<readonly [number, number, number, number]> = [
  // Forward (away from the core) and along the row, as dx, dy pairs.
  [1, 0, 0, 1],
  [0, -1, 1, 0],
  [-1, 0, 0, 1],
  [0, 1, 1, 0],
];

// Where a squad stands: its shooters in a row three tiles from the
// core, its healers in a row behind them. Tiles relative to the core.
export interface Formation {
  shooters: Offset[];
  healers: Offset[];
  fire: number; // the most the towers do to one shooter there
}

// The squad that destroys a stronghold of one level, or why none does.
export interface StrongholdSizing {
  ok: boolean;
  why: string;
  tier: Tier;
  shooters: number;
  healers: number;
  beside: number; // healers next to each shooter
  shooter: SiegeBody;
  healer: SiegeBody;
  taken: number; // hits a shooter loses a tick under full fire
  mended: number; // hits a tick it gets back
  damage: number; // hits a tick the row does
  ticks: number; // to break the core's rampart and the core
  working: number; // ticks the squad has at the stronghold
  energy: number; // bodies
  compounds: { [compound: string]: number };
  labEnergy: number;
  cost: number; // all of it, compounds at their worth in energy
  formations: Formation[];
  opened: number; // containers the same squad opens in the life it has left
}

export type StrongholdOption = "ignore" | "wait" | "attack";

export interface StrongholdInput {
  level: number;
  deployIn: number; // ticks until its towers appear; 0 when it stands
  collapseIn?: number; // ticks until it vanishes by itself, when known
  energyCapacity: number;
  spawns: number;
  rcl: number;
  walk: number; // ticks from the spawn to the stronghold
  tiers: Tier[]; // boost tiers the labs can serve for a whole squad now
  roomIncome: number; // energy a tick the colony earns in that room when it is free (0: it works nothing there)
  terminal: boolean;
  stored: number; // energy in storage
  reserve: number; // energy storage keeps back for defence
  calm: boolean; // the home room is not under attack
  nuker?: boolean; // a loaded nuker in range
}

export interface StrongholdVerdict {
  option: StrongholdOption;
  why: string;
  sizing?: StrongholdSizing;
  gain: number;
  cost: number;
  lines: string[]; // every way looked at, with its numbers
}

// Pure sums about Invader strongholds: what one does to a squad, what
// squad destroys it, what that costs, what it brings, and whether to.
//
// The ways there are:
//   ignore  it stands where we work nothing and its loot does not pay
//   wait    it vanishes by itself after 75,000 ticks; the keeper room is
//           left until then (KeeperProcess does this already)
//   avoid   nothing walks through its room (every keeper room is closed
//           to passing creeps already, world/SafeRoute.ts)
//   drain   stand far off, be shot at, heal: empties a tower in 100
//           shots, but the core refills it by dice. Worth something only
//           at level 1; the squad below is sized for full fire, so it
//           does not need it
//   attack  shooters three tiles from the core, where its melee
//           defenders cannot reach, healers behind them. Levels 1 to 3
//   boosts  the same squad made smaller and stronger by lab compounds
//   nuke    never: see `nuke`
export class StrongholdPlan {
  // Rows the squad can stand in: a side of the core where the tiles
  // three away are at least two from every rampart, so no defender
  // with ATTACK reaches them. Empty for levels 4 and 5.
  static formations(kind: StrongholdKind, shooters: number, beside: number): Formation[] {
    const out: Formation[] = [];
    const first = -Math.floor((shooters - 1) / 2);
    const rows = Array.from({ length: shooters }, (_, i) => first + i);
    const last = rows[rows.length - 1];
    // The row behind: one healer in the middle touches up to three
    // shooters; two each needs the row's own length; three each needs
    // one more at either end.
    const behind = beside >= 3 ? Array.from({ length: shooters + 2 }, (_, i) => first - 1 + i) : beside === 2 ? (shooters === 1 ? [0, 1] : rows) : [shooters === 2 ? first : Math.round((first + last) / 2)];
    for (const [fx, fy, ax, ay] of SIDES) {
      const at = (forward: number, along: number): Offset => [fx * forward + ax * along, fy * forward + ay * along];
      const front = rows.map((r) => at(3, r));
      const back = behind.map((r) => at(4, r));
      if ([...front, ...back].some(([x, y]) => StrongholdRules.gap(kind, x, y) < 2)) continue;
      out.push({ shooters: front, healers: back, fire: Math.max(...front.map(([x, y]) => StrongholdRules.fire(kind, x, y))) });
    }
    return out;
  }

  // The cheapest squad of this tier that stands the towers' full fire
  // and breaks the core in the life it has.
  //   hits: what is left to break (the core's rampart and the core), when seen
  static size(level: number, energyCapacity: number, tier: Tier, opts: { spawns?: number; walk?: number; hits?: number } = {}): StrongholdSizing {
    const kind = StrongholdRules.of(level);
    const arsenal = Arsenal.of(energyCapacity, tier);
    const shooter = arsenal.ranged;
    const healer = arsenal.healer;
    const none: StrongholdSizing = { ok: false, why: "", tier, shooters: 0, healers: 0, beside: 0, shooter, healer, taken: 0, mended: 0, damage: 0, ticks: 0, working: 0, energy: 0, compounds: {}, labEnergy: 0, cost: 0, formations: [], opened: 0 };
    if (!kind) return { ...none, why: `no stronghold has level ${level}` };
    if (StrongholdPlan.formations(kind, 1, 1).length === 0) {
      const strike = kind.defenders.reduce((sum, d) => sum + Math.min(d.n, 3) * d.strike, 0);
      const shoot = kind.defenders.reduce((sum, d) => sum + d.n * d.shoot, 0);
      const towers = kind.towers.length * StrongholdRules.TOWER_DAMAGE;
      return {
        ...none,
        why:
          level === 4
            ? `at level 4 every tile within shooting distance of the core is beside a rampart: ${towers} a tick from four towers, up to ${strike + shoot} more from its boosted creeps, and a fortifier that mends ${kind.mends} a tick on a rampart of ${kind.rampartHits}. That takes several creeps with the strongest boosts breaking in together, which this code does not steer`
            : `a level 5 stronghold is out of reach: six towers (${towers} a tick), eight creeps boosted fourfold (up to ${strike + shoot} more on one creep, which kills any creep in a tick), ramparts of ${kind.rampartHits} mended at ${kind.mends} a tick and raised against nukes`,
      };
    }
    const each = Arsenal.shooting(shooter, tier);
    const mend = Arsenal.healing(healer, tier);
    if (each <= 0 || mend <= 0) return { ...none, why: `a spawn with ${energyCapacity} energy makes no shooter or healer` };
    const spawns = Math.max(1, opts.spawns ?? 1);
    const walk = opts.walk ?? 0;
    const hits = opts.hits ?? kind.rampartHits + StrongholdRules.CORE_HITS;
    let why = "";
    for (let s = 1; s <= Tuning.STRONGHOLD_MAX_SHOOTERS; s++) {
      for (let k = 1; k <= 3; k++) {
        const formations = StrongholdPlan.formations(kind, s, k);
        if (formations.length === 0) continue;
        const fire = Math.max(...formations.map((f) => f.fire)) * Tuning.STRONGHOLD_FIRE_MARGIN;
        const taken = Arsenal.taken(fire, shooter, tier);
        // One volley must not get through the TOUGH parts and kill.
        if (taken >= Arsenal.hits(shooter) / 2) {
          why = `one tick of its fire (${Math.round(fire)}) takes ${Math.round(taken)} of a shooter's ${Arsenal.hits(shooter)} hits`;
          continue;
        }
        const mended = Arsenal.healing(shooter, tier) + k * mend;
        if (mended < taken * Tuning.SIEGE_HEAL_MARGIN) {
          why = `its towers take ${Math.round(taken)} hits a tick off a shooter; ${k} ${k === 1 ? "healer" : "healers"} beside it and its own HEAL give back ${mended}, short of the ${Math.round(taken * Tuning.SIEGE_HEAL_MARGIN)} wanted`;
          continue;
        }
        const h = formations[0].healers.length;
        const parts = s * Arsenal.parts(shooter) + h * Arsenal.parts(healer);
        const making = Math.ceil((parts * SPAWN_TICKS * Tuning.SIEGE_GATHER_SLACK) / spawns);
        const working = LIFE - walk - making - Tuning.STRONGHOLD_SPARE_TICKS;
        const damage = s * each;
        const ticks = Math.ceil(hits / damage);
        if (ticks > working) {
          why = `${s} ${s === 1 ? "shooter does" : "shooters do"} ${damage} a tick and would need ${ticks} ticks for ${hits} hits; made by ${spawns} ${spawns === 1 ? "spawn" : "spawns"} and after a walk of ${walk} the squad has ${Math.max(0, working)}`;
          break; // more healers do not make it faster: try more shooters
        }
        const need = SiegeBoosts.forSquad(arsenal, { w: 0, h, r: s });
        const energy = s * Arsenal.cost(shooter) + h * Arsenal.cost(healer);
        const units = Object.values(need.compounds).reduce((sum, n) => sum + n, 0);
        const opened = Math.min(kind.containers.length, Math.floor(((working - ticks) * damage) / kind.rampartHits));
        return {
          ok: true,
          why: `${s} ${s === 1 ? "shooter" : "shooters"} (${Arsenal.describe(shooter)}) and ${h} ${h === 1 ? "healer" : "healers"} (${Arsenal.describe(healer)})${tier > 0 ? `, boosted at tier ${tier}` : ""}: the towers take ${Math.round(taken)} a tick, healing gives ${mended}; ${damage} damage a tick breaks ${hits} hits in ${ticks} ticks of the ${working} the squad has`,
          tier,
          shooters: s,
          healers: h,
          beside: k,
          shooter,
          healer,
          taken,
          mended,
          damage,
          ticks,
          working,
          energy,
          compounds: need.compounds,
          labEnergy: need.energy,
          cost: energy + need.energy + units * Tuning.STRONGHOLD_COMPOUND_VALUE,
          formations,
          opened,
        };
      }
    }
    return { ...none, why: why || "no squad of three shooters is enough" };
  }

  // What the loot is worth in energy, and how much of it a squad that
  // opens `opened` containers brings.
  static loot(kind: StrongholdKind, terminal: boolean, opened: number = kind.containers.length): number {
    const share = terminal ? 1 : Tuning.STRONGHOLD_NO_TERMINAL_SHARE;
    return share * (kind.corePoints * Tuning.STRONGHOLD_CORE_POINT_VALUE + Math.min(opened, kind.containers.length) * kind.containerPoints * Tuning.STRONGHOLD_CONTAINER_POINT_VALUE);
  }

  // A nuke on the core: 10,000,000 on its tile and 5,000,000 around
  // breaks everything up to level 4, but it lands after 50,000 of the
  // stronghold's 75,000 ticks, destroys the loot with it (no ruin is
  // left by a nuke) and costs 300,000 energy and 5,000 ghodium. All it
  // buys is the room's income for what is left of the stronghold's
  // life. Level 5 raises its ramparts by the nuke's damage while it flies.
  static nuke(input: StrongholdInput): { gain: number; cost: number; why: string } {
    const cost = StrongholdRules.NUKE_ENERGY + StrongholdRules.NUKE_GHODIUM * Tuning.STRONGHOLD_COMPOUND_VALUE;
    const left = (input.collapseIn ?? StrongholdRules.LIFE_TICKS) + input.deployIn - StrongholdRules.NUKE_FLIGHT;
    const gain = input.level >= 5 ? 0 : Math.max(0, left) * input.roomIncome;
    const why =
      input.level >= 5
        ? "a level 5 stronghold raises its ramparts by a nuke's damage while the nuke flies"
        : left <= 0
          ? `a nuke lands after ${StrongholdRules.NUKE_FLIGHT} ticks, when the stronghold is already gone`
          : `a nuke lands after ${StrongholdRules.NUKE_FLIGHT} ticks and leaves no loot: it would free the room for ${left} ticks, worth ${Math.round(gain)} energy, for ${cost}`;
    return { gain, cost, why };
  }

  // Which way to take. Attacks only when the numbers work, the storage
  // can carry it and it pays; otherwise leaves the stronghold alone.
  static choose(input: StrongholdInput): StrongholdVerdict {
    const kind = StrongholdRules.of(input.level);
    const lines: string[] = [];
    const idle = (why: string, sizing?: StrongholdSizing): StrongholdVerdict => ({ option: input.roomIncome > 0 ? "wait" : "ignore", why, sizing, gain: 0, cost: 0, lines });
    if (!kind) return idle(`no stronghold has level ${input.level}`);
    const life = input.collapseIn ?? StrongholdRules.LIFE_TICKS / 2;
    const waiting = Math.round((life + input.deployIn) * input.roomIncome);
    lines.push(
      input.roomIncome > 0
        ? `wait: it vanishes by itself in ${input.collapseIn === undefined ? "about " : ""}${life + input.deployIn} ticks; the room's ${input.roomIncome.toFixed(1)} energy a tick is lost until then, ${waiting} in all`
        : "wait: costs nothing, we work nothing in its room",
    );
    const uptime = StrongholdRules.towerUptime(kind);
    lines.push(
      uptime >= 0.99
        ? "drain: no use, the core refills its towers at once"
        : `drain: a tower is 100 shots and the core refills it by dice, so its towers fire ${Math.round(uptime * 100)}% of the time; the squad is sized for all of it`,
    );
    const nuke = StrongholdPlan.nuke(input);
    lines.push(`nuke: no. ${nuke.why}`);

    let best: { sizing: StrongholdSizing; gain: number } | undefined;
    let refusal = "";
    for (const tier of [0, ...input.tiers.filter((t) => t > 0)] as Tier[]) {
      const sizing = StrongholdPlan.size(input.level, input.energyCapacity, tier, { spawns: input.spawns, walk: input.walk });
      if (!sizing.ok) {
        lines.push(`attack${tier > 0 ? ` with tier ${tier} boosts` : ""}: not possible, ${sizing.why}`);
        refusal ||= sizing.why;
        continue;
      }
      // The room is free from the kill to the tick it would have gone anyway.
      const freed = Math.max(0, life - sizing.ticks - input.walk) * input.roomIncome;
      const gain = Math.round(StrongholdPlan.loot(kind, input.terminal, sizing.opened) + freed);
      lines.push(`attack${tier > 0 ? ` with tier ${tier} boosts` : ""}: ${sizing.why}. Costs ${Math.round(sizing.cost)} energy${tier > 0 ? " with the compounds at their worth" : ""}; brings ${gain} (loot ${Math.round(StrongholdPlan.loot(kind, input.terminal, sizing.opened))}, room freed ${Math.round(freed)})`);
      if (!best || gain - sizing.cost > best.gain - best.sizing.cost) best = { sizing, gain };
    }
    if (!best) return idle(`it cannot be attacked from here: ${refusal}`);
    const { sizing, gain } = best;
    const result = (option: StrongholdOption, why: string): StrongholdVerdict => ({ option, why, sizing, gain, cost: sizing.cost, lines });
    const rest = input.roomIncome > 0 ? "wait" : "ignore";
    if (gain < sizing.cost * Tuning.STRONGHOLD_MIN_RETURN) return result(rest, `an attack would bring ${gain} energy for ${Math.round(sizing.cost)}, under the ${Tuning.STRONGHOLD_MIN_RETURN} times wanted`);
    if (input.rcl < Tuning.STRONGHOLD_FROM_LEVEL) return result(rest, `an attack would pay, but strongholds are attacked from controller level ${Tuning.STRONGHOLD_FROM_LEVEL}`);
    if (!input.calm) return result(rest, "an attack would pay, but the home room is under attack");
    if (input.deployIn > 0) return result(rest, `an attack would pay; it cannot be hurt for ${input.deployIn} more ticks while it deploys`);
    if (input.collapseIn !== undefined && input.collapseIn < sizing.ticks + input.walk + (LIFE - sizing.working)) return result(rest, `it vanishes in ${input.collapseIn} ticks, before a squad could finish`);
    const wanted = input.reserve + sizing.energy + sizing.labEnergy + Tuning.STRONGHOLD_SPARE_ENERGY;
    if (input.stored < wanted) return result(rest, `an attack would pay, but storage holds ${input.stored} energy and ${wanted} is wanted first (the defence reserve, the squad and ${Tuning.STRONGHOLD_SPARE_ENERGY} to spare)`);
    return result("attack", `it pays: ${gain} energy for ${Math.round(sizing.cost)}. ${sizing.why}`);
  }
}
