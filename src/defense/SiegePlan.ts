import { Tuning } from "../config/Tuning";
import { Matcher, Point } from "../hauling/Matcher";
import { Attacker, ThreatLevel, ThreatModel } from "./ThreatModel";

// An enemy group added up: how many creeps and which parts.
export interface Force {
  n: number;
  dangerous: number; // creeps that can do damage
  attack: number;
  ranged: number;
  work: number;
  heal: number;
}

export interface SafeModeFacts {
  level: ThreatLevel; // the threat as rated this tick, waiting force included
  attackers: Attacker[]; // those in the room the bot may fire on
  vital: Array<{ pos: Point; type: string; health: number }>; // spawns, towers, storage; health as a share of full
  controller: Point;
  // The rampart of the line that is being broken: at the rate measured,
  // the ticks until it falls, and whether the battle model has our
  // towers and defenders kill the force first.
  // Defenders the model counts on must be standing in the room.
  breach?: { ticks: number; held: boolean };
}

// The rules for a room an enemy keeps coming back to. A raid that walks
// in is rated by ThreatModel from who stands in the room. A siege is
// different: the enemy waits one step over the border, steps in and out
// to draw tower fire, and brings in the wreckers when the towers are dry.
// So the room remembers the strongest force it saw, counts it as present
// for a while after it steps out, and prepares for it.
export class SiegePlan {
  static readonly NONE: Force = { n: 0, dangerous: 0, attack: 0, ranged: 0, work: 0, heal: 0 };

  static force(attackers: Attacker[]): Force {
    const f: Force = { ...SiegePlan.NONE };
    for (const a of attackers) {
      f.n++;
      if (ThreatModel.isDangerous(a)) f.dangerous++;
      f.attack += a.attack;
      f.ranged += a.ranged;
      f.work += a.work;
      f.heal += a.heal;
    }
    return f;
  }

  static weight(f: Force): number {
    return f.attack + f.ranged + f.work + f.heal;
  }

  static add(a: Force, b: Force): Force {
    return {
      n: a.n + b.n,
      dangerous: a.dangerous + b.dangerous,
      attack: a.attack + b.attack,
      ranged: a.ranged + b.ranged,
      work: a.work + b.work,
      heal: a.heal + b.heal,
    };
  }

  // How to rate a force that is not in the room this tick. Towers reach
  // the border at their weakest (150 damage); healers standing together
  // mend 12 a part. If that out-does the towers, the towers cannot hold.
  static waitingLevel(f: Force, armedTowers: number): ThreatLevel {
    if (f.dangerous === 0) return 0;
    return armedTowers > 0 && armedTowers * ThreatModel.towerDamage(20) > f.heal * 12 ? 2 : 3;
  }

  // Should safe mode be used now? Returns the reason, or nothing.
  // Waiting for a spawn to be half gone is too late against wreckers:
  // 36 WORK parts take 1,800 hits a tick. And a CLAIM creep that reaches
  // the controller blocks safe mode altogether. So it goes on when
  //   - a spawn, tower or storage is under half health with danger here;
  //   - the towers cannot hold and a dangerous creep is close to one;
  //   - an enemy CLAIM creep nears the controller during an attack;
  //   - the towers cannot hold, the battle model finds no defenders that
  //     win, and a rampart of the line is about to fall.
  static safeMode(facts: SafeModeFacts): string | undefined {
    if (facts.level < 2) return undefined;
    const failing = facts.vital.find((v) => v.health < Tuning.SAFE_MODE_HEALTH);
    if (failing) return `a ${failing.type} is under half health with attackers present`;
    const claimer = facts.attackers.find((a) => (a.claim ?? 0) > 0 && Matcher.range(a.pos, facts.controller) <= Tuning.SAFE_MODE_CLAIM_RANGE);
    if (claimer) return "an enemy CLAIM creep is nearing the controller during an attack, and it would block safe mode";
    if (facts.level < 3) return undefined;
    // A wall that falls lets a boosted squad at everything at once, and
    // safe mode keeps the wall to be repaired behind. Only when nothing
    // we have can kill them: a force that can be beaten is fought.
    if (facts.breach && !facts.breach.held && facts.breach.ticks <= Tuning.SAFE_MODE_BREACH_TICKS) {
      return `a rampart of the line falls in about ${Math.ceil(facts.breach.ticks)} ticks and the battle model finds nothing that kills the force first`;
    }
    for (const a of facts.attackers) {
      if (!ThreatModel.isDangerous(a)) continue;
      const near = facts.vital.find((v) => Matcher.range(a.pos, v.pos) <= Tuning.SAFE_MODE_CORE_RANGE);
      if (near) return `the towers cannot hold and an attacker is within ${Tuning.SAFE_MODE_CORE_RANGE} tiles of a ${near.type}`;
    }
    return undefined;
  }

  // Which defenders to make against a force: how many for close combat
  // and how many ranged. Close combat does five times the damage for
  // the energy, but only reaches what stands next to a rampart, which
  // wall-breakers and close fighters must. Ranged creeps and healers
  // stand off, where only towers and ranged defenders reach them.
  // So: one ranged defender when the force has healers or ranged
  // creeps and there is room for two or more, and all ranged when the
  // force has nothing that must come close.
  static mix(force: Force, most: number): { melee: number; ranged: number } {
    if (force.dangerous === 0) return { melee: 0, ranged: 0 };
    const total = Math.max(1, Math.min(most, Math.ceil(force.dangerous * Tuning.DEFENDERS_PER_ATTACKER)));
    if (force.work + force.attack === 0) return { melee: 0, ranged: total };
    const ranged = total >= 2 && force.heal + force.ranged > 0 ? Math.max(1, Math.floor(total / 3)) : 0;
    return { melee: total - ranged, ranged };
  }

  // The tiles on the base's side of the rampart line: everything that
  // can be walked to from `start` without crossing the room's walls or
  // stepping off the far side of the line. Line tiles themselves count.
  // Defenders move only on these, so they never leave cover.
  static inside(start: Point, line: Set<number>, walkable: (x: number, y: number) => boolean): Set<number> {
    const seen = new Set<number>([start.x * 50 + start.y]);
    const queue: Point[] = [start];
    while (queue.length > 0) {
      const p = queue.pop()!;
      // A line tile is inside, but the search does not go on through it.
      if (line.has(p.x * 50 + p.y)) continue;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const x = p.x + dx;
          const y = p.y + dy;
          if (x < 1 || y < 1 || x > 48 || y > 48 || !walkable(x, y)) continue;
          const key = x * 50 + y;
          if (seen.has(key)) continue;
          seen.add(key);
          queue.push({ x, y });
        }
      }
    }
    return seen;
  }

  // Where a defender stands: on the free rampart nearest the enemy, so
  // it strikes whoever comes to break the wall and cannot be shot at
  // from a distance without the rampart taking the damage first.
  static post(from: Point, enemy: Point, ramparts: Point[], taken: Set<number>): Point | undefined {
    let best: Point | undefined;
    let bestScore = Infinity;
    for (const r of ramparts) {
      if (taken.has(r.x * 50 + r.y)) continue;
      const score = Matcher.range(r, enemy) * 100 + Matcher.range(r, from);
      if (score < bestScore) {
        best = r;
        bestScore = score;
      }
    }
    return best;
  }

  // One enemy for all close fighters. Each defender choosing the enemy
  // nearest to itself puts one defender on each attacker, and damage
  // spread like that is healed away. So they share a target: the enemy
  // with the most free posts right beside it, wall-breakers first, then
  // the most hurt. The last choice is kept while it still has two posts
  // beside it, so the fighters do not walk to and fro. No target when
  // nobody has two posts beside it: then each takes its nearest.
  static rally(enemies: Array<{ id: string; pos: Point; work: number; hits: number }>, posts: Point[], taken: Set<number>, last?: string): string | undefined {
    let best: { id: string; n: number; work: number; hits: number } | undefined;
    for (const e of enemies) {
      const n = posts.filter((r) => !taken.has(r.x * 50 + r.y) && Matcher.range(r, e.pos) <= 1).length;
      if (n < 2) continue;
      if (e.id === last) return e.id;
      const w = e.work > 0 ? 1 : 0;
      if (!best || w > best.work || (w === best.work && (n > best.n || (n === best.n && e.hits < best.hits)))) best = { id: e.id, n, work: w, hits: e.hits };
    }
    return best?.id;
  }

  // Is loose energy at this spot off limits? While an enemy force is
  // here or next door, haulers and workers leave piles, tombstones and
  // ruins alone when they lie near an enemy or near the rampart line:
  // fetching them puts civilians on the defenders' posts and paths.
  // Storage and containers behind the wall serve instead.
  static shunLoose(colony: { siege?: number; wall?: { t: number[] } } | undefined, pos: Point, hostiles: Array<{ pos: Point }>, now: number): boolean {
    if (!colony || colony.siege === undefined || colony.siege <= now) return false;
    // A lull: with no enemy in the room everything lying about is
    // collected, the piles by the wall included.
    if (hostiles.length === 0) return false;
    if (hostiles.some((h) => Matcher.range(h.pos, pos) <= Tuning.LOOSE_SHUN_ENEMY)) return true;
    for (const key of colony.wall?.t ?? []) {
      if (Math.max(Math.abs(Math.floor(key / 50) - pos.x), Math.abs((key % 50) - pos.y)) <= Tuning.LOOSE_SHUN_LINE) return true;
    }
    return false;
  }

  // The defence reserve for a room of this level (see DEFENCE_RESERVE).
  static reserve(level: number): number {
    return Tuning.DEFENCE_RESERVE[Math.max(0, Math.min(level, Tuning.DEFENCE_RESERVE.length - 1))] ?? 0;
  }

  // Below how much stored energy workers leave the storage alone: half
  // the reserve in peace, a quarter (never under the siege floor) while
  // an enemy force is about. What is under that line is for the tower
  // and for the spawn, which haulers fill whatever the level.
  static workerFloor(level: number, underSiege: boolean): number {
    const reserve = SiegePlan.reserve(level);
    return underSiege ? Math.max(Tuning.SIEGE_STORAGE_FLOOR, reserve / 4) : reserve / 2;
  }

  // Under how much stored energy the upgraders' container is not
  // filled in quiet times: storage is filled first.
  //   floor: the reserve kept for now (colony.reserveFrom.now)
  static savingLine(floor: number): number {
    return Math.max(Math.min(floor - Tuning.EXCESS_RESERVE_ENERGY, Tuning.RESERVE_CUSHION), Math.floor(floor * Tuning.RESERVE_HOLD_SHARE));
  }

  // Should upgrading wait for defence? Returns the reason, or nothing.
  // Energy sent to the controller is gone; under attack it is needed
  // for towers, defenders and walls. Upgrading waits while an enemy
  // force is about, and at war until storage holds the defence stock
  // and the ramparts stand at their war goal.
  // Never when the controller is close to losing a level.
  //   stored: energy in storage, or nothing when there is no storage
  static holdUpgrading(colony: { siege?: number; war?: number; wallLow?: boolean; spend?: boolean }, stored: number | undefined, downgrade: number | undefined, now: number, guard: number = Tuning.CONTROLLER_GUARD_TICKS): string | undefined {
    if (downgrade !== undefined && downgrade < guard) return undefined;
    if (colony.siege !== undefined && colony.siege > now) return "an enemy force is here or next door";
    if (colony.war !== undefined && stored !== undefined && !colony.spend) {
      return `at war: storage holds ${stored}, kept for defence until the stock is well filled (${Tuning.WAR_UPGRADE_ABOVE}, or ${Tuning.WAR_UPGRADE_EXPOSED[0]} while safe mode runs or cools down)`;
    }
    if (colony.war !== undefined && colony.wallLow) return "at war, and the ramparts are not yet at their war goal";
    return undefined;
  }

  // At war, may storage energy go to upgrading? It starts well above
  // the defence stock and stops at the stock, so that upgraders are not
  // ordered and left idle each time storage crosses one line. A room
  // that has needed safe mode (it runs, or cools down and cannot be
  // started again) is exposed: there both lines are much higher.
  static spending(before: boolean, stored: number | undefined, exposed = false): boolean {
    if (stored === undefined) return true;
    const [start, stop] = exposed ? Tuning.WAR_UPGRADE_EXPOSED : [Tuning.WAR_UPGRADE_ABOVE, Tuning.WAR_STOCK_ENERGY];
    return stored >= start || (before && stored >= stop);
  }

  // How strong ramparts should be. At war the goal is higher: the wall
  // has to outlast wreckers long enough for towers and defenders to work.
  // The order at war is: walls to the usual goal, then the defence stock
  // in storage, then walls to the higher goal from what storage holds
  // above the stock. So the higher goal applies only while `raise` is
  // on (see raising).
  static rampartGoal(level: number, war: boolean, raise = true): number {
    const base = Tuning.RAMPART_HITS[level] ?? 0;
    return war && raise ? base * Tuning.WAR_RAMPART_FACTOR : base;
  }

  // Is the room open to every player, or soon? `status` and `endsAt`
  // are what the game's map says of the room: "normal", or "novice" or
  // "respawn" with the time (ms) its protection ends. Unknown counts as
  // not open: a private server has no such areas to wait for.
  static open(status: string | undefined, endsAt: number | null | undefined, now: number): boolean {
    if (status === undefined) return false;
    if (status === "normal") return true;
    return typeof endsAt === "number" && endsAt - now <= Tuning.WALL_BRACE_LEAD_DAYS * 86400000;
  }

  // In peace: may the walls be raised to the higher goal from spare
  // energy? Only in a room that is open or soon will be, and only while
  // storage holds more than the room needs for its ordinary work.
  static bracing(before: boolean, stored: number | undefined, open: boolean): boolean {
    if (!open || stored === undefined) return false;
    return stored >= Tuning.WALL_BRACE_STOCK || (before && stored >= Tuning.WALL_BRACE_FLOOR);
  }

  // May the walls be raised past the usual goal now? Yes once storage
  // holds the stock, and then until it has sunk to the floor below it:
  // the gap keeps builders from stopping each time one takes a load.
  // Always when the room has no storage to keep a stock in.
  static raising(before: boolean, stored: number | undefined): boolean {
    if (stored === undefined) return true;
    return stored >= Tuning.WAR_STOCK_ENERGY || (before && stored >= Tuning.WAR_STOCK_FLOOR);
  }
}
