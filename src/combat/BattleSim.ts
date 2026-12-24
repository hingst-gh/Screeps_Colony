// A small model of a Screeps fight, used to try plans before creeps are
// made. It knows nothing of the Game object: it takes both sides as
// plain data, plays them tick by tick by the game's rules, and says how
// it ended. Each side is played by a `Policy`, a function that gives
// every unit its orders for the tick; the enemy's policy comes from what
// has been seen of that player (Playbooks.ts).
//
// Rules modelled (from the game's documentation):
// - all orders of a tick are given on the state at its start, and all
//   damage and healing land together;
// - a creep can move, shoot and heal in the same tick, but ATTACK and
//   HEAL exclude each other, and so do RANGED_ATTACK and ranged healing;
// - damage destroys body parts from the front, 100 hits each;
// - a creep on its own side's rampart takes no damage: the rampart does;
// - towers do 600 at 5 tiles or nearer, falling to 150 at 20 or more.
// Not modelled: boosts, fatigue beyond "needs MOVE parts", and terrain
// other than blocked tiles.
export type Part = "attack" | "ranged" | "heal" | "work" | "move" | "tough" | "other";

export interface Unit {
  id: string;
  side: 0 | 1;
  x: number;
  y: number;
  body: Part[]; // front first
  hits: number;
  power?: number; // each fighting part counts this many times (boosted creeps)
}

export interface SimTower {
  side: 0 | 1;
  x: number;
  y: number;
}

export interface Battle {
  units: Unit[];
  towers: SimTower[];
  ramparts: Record<number, { side: 0 | 1; hits: number }>; // by x*50+y
  blocked?: (x: number, y: number) => boolean;
  towerShare?: number; // part of full tower damage to count for side 0 (a margin for missed shots and refilling)
}

export interface Order {
  move?: { x: number; y: number }; // step one tile toward this spot
  attack?: string; // unit id, adjacent
  ranged?: string; // unit id, within 3
  heal?: string; // unit id: adjacent heals 12 a part, within 3 heals 4
  wreck?: number; // rampart key, adjacent: WORK dismantles, else ATTACK, else RANGED_ATTACK within 3
}

export interface Orders {
  units: Record<string, Order>;
  towers: Array<string | undefined>; // target unit id for each tower of the side, in order
}

export type Policy = (battle: Battle, side: 0 | 1) => Orders;

export interface Outcome {
  ticks: number;
  left: [number, number]; // units alive on each side
  lost: [number, number]; // body parts' energy value lost by each side
  breached: boolean; // a rampart of side 0 fell
  winner: 0 | 1 | undefined; // the side with units left when the other has none
}

const PRICE: Record<Part, number> = { attack: 80, ranged: 150, heal: 250, work: 100, move: 50, tough: 10, other: 50 };

export class BattleSim {
  static range(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  // Working parts of a kind: the front ones are lost first.
  static parts(unit: Unit, kind: Part): number {
    const alive = Math.min(unit.body.length, Math.ceil(unit.hits / 100));
    let n = 0;
    for (let i = unit.body.length - alive; i < unit.body.length; i++) if (unit.body[i] === kind) n++;
    return kind === "move" ? n : n * (unit.power ?? 1);
  }

  static cost(unit: Unit): number {
    return unit.body.reduce((sum, p) => sum + PRICE[p], 0);
  }

  static towerDamage(range: number): number {
    if (range <= 5) return 600;
    if (range >= 20) return 150;
    return Math.round(600 - ((range - 5) * 450) / 15);
  }

  // One tick. Changes `battle` in place.
  static step(battle: Battle, policies: [Policy, Policy]): void {
    const orders = [policies[0](battle, 0), policies[1](battle, 1)];
    const byId: Record<string, Unit> = {};
    for (const u of battle.units) byId[u.id] = u;
    const damage: Record<string, number> = {};
    const healing: Record<string, number> = {};
    const wall: Record<number, number> = {};
    const hit = (target: Unit, amount: number): void => {
      const cover = battle.ramparts[target.x * 50 + target.y];
      if (cover && cover.side === target.side) wall[target.x * 50 + target.y] = (wall[target.x * 50 + target.y] ?? 0) + amount;
      else damage[target.id] = (damage[target.id] ?? 0) + amount;
    };
    for (const u of battle.units) {
      const o = orders[u.side].units[u.id];
      if (!o) continue;
      const near = o.heal ? byId[o.heal] : undefined;
      const healsNear = near !== undefined && near.side === u.side && BattleSim.range(u, near) <= 1 && BattleSim.parts(u, "heal") > 0;
      const healsFar = near !== undefined && near.side === u.side && !healsNear && BattleSim.range(u, near) <= 3 && BattleSim.parts(u, "heal") > 0;
      if (healsNear) healing[near!.id] = (healing[near!.id] ?? 0) + BattleSim.parts(u, "heal") * 12;
      if (healsFar) healing[near!.id] = (healing[near!.id] ?? 0) + BattleSim.parts(u, "heal") * 4;
      // ATTACK gives way to healing; RANGED_ATTACK only to ranged healing.
      const melee = o.attack ? byId[o.attack] : undefined;
      if (melee && !healsNear && !healsFar && melee.side !== u.side && BattleSim.range(u, melee) <= 1) hit(melee, BattleSim.parts(u, "attack") * 30);
      const shot = o.ranged ? byId[o.ranged] : undefined;
      if (shot && !healsFar && shot.side !== u.side && BattleSim.range(u, shot) <= 3) hit(shot, BattleSim.parts(u, "ranged") * 10);
      if (o.wreck !== undefined && battle.ramparts[o.wreck] && battle.ramparts[o.wreck].side !== u.side) {
        const spot = { x: Math.floor(o.wreck / 50), y: o.wreck % 50 };
        const r = BattleSim.range(u, spot);
        let amount = 0;
        if (r <= 1 && !healsNear && !healsFar && !melee) amount = BattleSim.parts(u, "work") * 50 || BattleSim.parts(u, "attack") * 30;
        if (amount === 0 && r <= 3 && !healsFar && !shot) amount = BattleSim.parts(u, "ranged") * 10;
        wall[o.wreck] = (wall[o.wreck] ?? 0) + amount;
      }
    }
    for (const side of [0, 1] as const) {
      const towers = battle.towers.filter((t) => t.side === side);
      towers.forEach((t, i) => {
        const target = orders[side].towers[i] ? byId[orders[side].towers[i]!] : undefined;
        if (target && target.side !== side) hit(target, BattleSim.towerDamage(BattleSim.range(t, target)) * (side === 0 ? (battle.towerShare ?? 1) : 1));
      });
    }
    // Moves: a unit steps to the free neighbouring tile nearest its goal,
    // if that brings it closer. A tile is free when nobody stays on it
    // and nobody claimed it this tick.
    const taken = new Set<number>();
    const movers: Array<{ u: Unit; goal: { x: number; y: number } }> = [];
    for (const u of battle.units) {
      const o = orders[u.side].units[u.id];
      if (o?.move && BattleSim.parts(u, "move") > 0 && (o.move.x !== u.x || o.move.y !== u.y)) movers.push({ u, goal: o.move });
      else taken.add(u.x * 50 + u.y);
    }
    for (const { u, goal } of movers) {
      let best: { x: number; y: number } | undefined;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const to = { x: u.x + dx, y: u.y + dy };
          const key = to.x * 50 + to.y;
          const foe = battle.ramparts[key] !== undefined && battle.ramparts[key].side !== u.side;
          if ((dx === 0 && dy === 0) || taken.has(key) || foe || battle.blocked?.(to.x, to.y) || to.x < 1 || to.y < 1 || to.x > 48 || to.y > 48) continue;
          const d = BattleSim.range(to, goal) * 100 + Math.abs(to.x - goal.x) + Math.abs(to.y - goal.y);
          if (!best || d < BattleSim.range(best, goal) * 100 + Math.abs(best.x - goal.x) + Math.abs(best.y - goal.y)) best = to;
        }
      }
      if (!best || BattleSim.range(best, goal) >= BattleSim.range(u, goal)) {
        taken.add(u.x * 50 + u.y);
        continue;
      }
      taken.add(best.x * 50 + best.y);
      u.x = best.x;
      u.y = best.y;
    }
    for (const u of battle.units) u.hits = Math.min(u.body.length * 100, u.hits - (damage[u.id] ?? 0) + (healing[u.id] ?? 0));
    battle.units = battle.units.filter((u) => u.hits > 0);
    for (const [key, amount] of Object.entries(wall)) {
      const r = battle.ramparts[Number(key)];
      if (!r) continue;
      r.hits -= amount;
      if (r.hits <= 0) delete battle.ramparts[Number(key)];
    }
  }

  // Plays until one side is gone, a rampart of side 0 falls (when
  // `stopAtBreach`), or `most` ticks have passed.
  static run(start: Battle, policies: [Policy, Policy], most: number, stopAtBreach = false): Outcome {
    const battle: Battle = {
      units: start.units.map((u) => ({ ...u, body: u.body })),
      towers: start.towers,
      ramparts: Object.fromEntries(Object.entries(start.ramparts).map(([k, r]) => [k, { ...r }])),
      blocked: start.blocked,
      towerShare: start.towerShare,
    };
    const worth: [number, number] = [0, 0];
    for (const u of battle.units) worth[u.side] += BattleSim.cost(u);
    const walls = Object.values(battle.ramparts).filter((r) => r.side === 0).length;
    let ticks = 0;
    let breached = false;
    const alive = (side: 0 | 1): number => battle.units.filter((u) => u.side === side).length;
    // A side with towers fights on with no creeps left.
    const stands = (side: 0 | 1): boolean => alive(side) > 0 || battle.towers.some((t) => t.side === side);
    while (ticks < most && stands(0) && stands(1)) {
      BattleSim.step(battle, policies);
      ticks++;
      breached = Object.values(battle.ramparts).filter((r) => r.side === 0).length < walls;
      if (breached && stopAtBreach) break;
    }
    const lost: [number, number] = [worth[0], worth[1]];
    for (const u of battle.units) lost[u.side] -= BattleSim.cost(u);
    const left: [number, number] = [alive(0), alive(1)];
    return { ticks, left, lost, breached, winner: stands(0) && !stands(1) ? 0 : stands(1) && !stands(0) ? 1 : undefined };
  }
}
