import { Battle, BattleSim, Order, Orders, Part, Policy, Unit } from "../combat/BattleSim";
import { Playbooks } from "../combat/Playbooks";
import { Tuning } from "../config/Tuning";
import { Tile } from "./EntryScore";

// One mind for a whole siege squad (docs/guide/siege-plan.md, sections
// 5 to 7). Each tick it looks at the fight as plain data and gives every
// creep its orders together, so the squad acts as one group: it goes in
// as a block, heals the creep that will be hit, shoots what steps into
// the gap, changes to the other way in when this one is not working, and
// leaves together when healing falls behind.
//
// It is a `Policy` of the battle model, so a siege can be played ahead
// in tests and before creeps are made. The same function is meant to
// steer real creeps later, from a `Battle` built out of the room.
export interface WayIn {
  wall: number; // rampart or wall to break, as x * 50 + y
  stand: Tile[]; // tiles next to it for the wreckers
  support: Tile[]; // tiles behind those for healers and ranged fighters
}

export interface SquadPlan {
  ways: WayIn[]; // first choice, then the alternatives
  retreat: Tile; // where the squad goes when it withdraws
  drain?: Tile[]; // with no way in: where healers stand to draw the towers' fire
  minHealers?: number; // with fewer healers alive the squad withdraws
  gap?: Tile; // the open tile of the fallen wall the way leads through
  tight?: boolean; // a boosted squad leaving: healers strictly last, nobody runs ahead of them
  file?: boolean; // the way leads through the gap of a fallen wall: nobody walks away from the creep behind it
  more?: boolean; // a wrecker of the squad is alive just outside the room: having none inside is not the end
  shoot?: boolean; // no wreckers: the ranged fighters are the front and shoot the wall from the `stand` tiles, two or three tiles off
}

// What the squad remembers between ticks. Plain data, so it can live in
// Memory.
export interface SquadState {
  tick: number;
  way: number; // index into plan.ways
  behind: number; // ticks running with healing below damage
  closing?: number; // ticks the struck creep was given to fall back to healers that are near but not beside it
  held?: number; // ticks running that the squad stayed to shoot down defenders in the open
  run?: number; // ticks running the same creep was hit
  retreating?: string; // why the squad is leaving
  done?: boolean; // the wall is broken
  hits: Record<string, number>; // each creep's health last tick
  struck?: string; // the creep that lost most health last tick
  resting: Record<string, boolean>; // front creeps that stepped back to be healed
  sampleAt: number; // tick and strength of the wall at the last look
  sampleHits: number;
  column?: boolean; // the squad jammed in a narrow passage and marches as a column until its wreckers are at the wall
  toil?: number; // orders to work at this wall given to wreckers so far, one per wrecker and tick
  worked?: number; // wall damage our creeps were ordered to do since that look
  stuck: number; // ticks the wall has not weakened while we stood at it
  posts?: { wall: number; of: Record<string, number> }; // the front tile (x*50+y) each wrecker was given at the wall now worked on
  early?: { gap: number; ticks: number; passed?: string[] }; // ticks the squad has waited at a gap for its ranged fighter to go through
  leash?: { far: number; at: number; leaving: boolean; wall?: number }; // the squad's summed distance to where it is going, and since when that has not shrunk
  lag?: { n: number; at: number }; // the wreckers' furthest distance to their tiles, and since when it has not shrunk
  wary?: Record<string, boolean>; // ranged fighters that were struck from a rampart and keep out of such reach from then on
  mended?: number; // hits a tick the defender was seen to put back into the wall we worked on
  log: string[]; // decisions, newest last
}

const tileOf = (key: number): Tile => ({ x: Math.floor(key / 50), y: key % 50 });

export class SquadBrain {
  static start(): SquadState {
    return { tick: 0, way: 0, behind: 0, hits: {}, resting: {}, sampleAt: 0, sampleHits: 0, stuck: 0, log: [] };
  }

  // Raw damage a tick that can land on this creep where it stands.
  static threat(battle: Battle, unit: Unit, skip?: Set<string>): number {
    let raw = 0;
    for (const t of battle.towers) {
      if (t.side === unit.side || (t.energy !== undefined && t.energy < 10)) continue;
      raw += BattleSim.towerDamage(BattleSim.range(t, unit));
    }
    for (const f of battle.units) {
      if (f.side === unit.side || skip?.has(f.id)) continue;
      const r = BattleSim.range(f, unit);
      if (r <= 1) raw += BattleSim.parts(f, "attack") * 30;
      if (r <= 3) raw += BattleSim.parts(f, "ranged") * 10;
    }
    return raw;
  }

  // Healing a tick that reaches this creep from where the healers stand.
  static healingOn(mine: Unit[], unit: Unit): number {
    let sum = 0;
    for (const h of mine) {
      const r = BattleSim.range(h, unit);
      if (r <= 1) sum += BattleSim.parts(h, "heal") * 12;
      else if (r <= 3) sum += BattleSim.parts(h, "heal") * 4;
    }
    return sum;
  }

  private static say(state: SquadState, text: string): void {
    state.log.push(`${state.tick}: ${text}`);
    if (state.log.length > 20) state.log.shift();
  }

  static policy(plan: SquadPlan, state: SquadState): Policy {
    return (battle, side) => {
      const orders: Orders = { units: {}, towers: [] };
      const mine = battle.units.filter((u) => u.side === side);
      const foes = battle.units.filter((u) => u.side !== side);
      state.tick++;

      // Who was hit: the defender usually stays on the same creep.
      let worst = 0;
      const before = state.struck;
      for (const u of mine) {
        const drop = (state.hits[u.id] ?? u.hits) - u.hits;
        if (drop > worst) {
          worst = drop;
          state.struck = u.id;
        }
      }
      // How many ticks running the same creep was hit.
      state.run = worst > 0 ? (state.struck === before ? (state.run ?? 0) + 1 : 1) : 0;
      state.hits = {};
      for (const u of mine) state.hits[u.id] = u.hits;

      // By what the body was made of, not by what is left of it. Parts
      // die from the front: a wrecker of 25 WORK and 25 MOVE has no WORK
      // left at half its hits, which is exactly when it must step back;
      // sorted by living parts it had no role then and got no orders.
      const made = (u: Unit, kind: Part): boolean => u.body.includes(kind);
      const healers = mine.filter((u) => made(u, "heal") && !made(u, "work") && !made(u, "ranged"));
      const guns = mine.filter((u) => made(u, "ranged") && !made(u, "work"));
      // Shooting a wall down from a distance, the ranged fighters are the
      // front: they take the wreckers' place in everything below.
      const wreckers = plan.shoot ? guns : mine.filter((u) => made(u, "work"));
      const shooters = plan.shoot ? [] : guns;
      const reach = plan.shoot ? 3 : 1;

      let way = plan.ways[state.way];
      if (!state.done && way && !battle.ramparts[way.wall]) {
        state.done = true;
        SquadBrain.say(state, `the wall at ${tileOf(way.wall).x},${tileOf(way.wall).y} is broken`);
      }

      // The other way in, judged every so often from what is seen.
      if (!state.done && !state.retreating && way) {
        const atWall = wreckers.some((w) => BattleSim.range(w, tileOf(way.wall)) <= reach);
        const now = battle.ramparts[way.wall].hits;
        if (state.sampleAt === 0 && atWall) {
          state.sampleAt = state.tick;
          state.sampleHits = now;
          state.worked = 0;
        } else if (state.sampleAt > 0 && state.tick - state.sampleAt >= Tuning.SIEGE_RESCORE_TICKS) {
          const span = state.tick - state.sampleAt;
          const rate = (state.sampleHits - now) / span;
          state.stuck = rate <= 0 ? state.stuck + span : 0;
          const power = plan.shoot ? wreckers.reduce((sum, w) => sum + BattleSim.parts(w, "ranged") * 10, 0) : wreckers.slice(0, 3).reduce((sum, w) => sum + BattleSim.parts(w, "work") * 50, 0);
          // What the defender really mends: what our creeps at the wall
          // take off it, less what it lost. Believed over the count of
          // its WORK parts when the room is judged again.
          // Counted from the orders given tick by tick, not from who stands
          // at the wall at the end: creeps that arrived late, stepped back
          // to their healers or were busy with a defender took nothing off
          // it, and that must not read as the defender's mending. (Seen in
          // self-play: 340 damage in 25 ticks was judged "repaired as fast
          // as it is broken".) Believed only when they worked at least half
          // the time.
          const applied = (state.worked ?? 0) / span;
          if (applied > 0 && applied >= power * 0.5) state.mended = Math.max(0, Math.round(applied - rate));
          state.worked = 0;
          const here = rate > 0 ? now / rate : Infinity;
          // Both walls are judged at the pace really reached here: the
          // defender mends the other wall too, and creeps that found no
          // place here will find none there. Judged at full strength,
          // the other wall always looked quicker: with one wrecker of
          // three at work a squad gave up a wall it had a fifth through
          // and walked round the base under fire (practice match). And
          // a squad not yet at work has no pace to judge by.
          const atWork = applied >= power * 0.5 && rate > 0;
          const pace = atWork ? Math.min(power, rate) : power;
          let pick = -1;
          let pickTicks = Infinity;
          const from = tileOf(way.wall);
          plan.ways.forEach((other, i) => {
            const r = battle.ramparts[other.wall];
            if (i === state.way || !r || power <= 0) return;
            const ticks = r.hits / pace + BattleSim.range(tileOf(other.wall), from);
            if (ticks < pickTicks) {
              pick = i;
              pickTicks = ticks;
            }
          });
          if (pick >= 0 && ((atWork && pickTicks < here * Tuning.SIEGE_SWITCH_SHARE) || state.stuck >= Tuning.SIEGE_STUCK_TICKS)) {
            SquadBrain.say(state, `changing the way in: ${Number.isFinite(here) ? Math.round(here) : "no end of"} ticks left here, about ${Math.round(pickTicks)} at the other`);
            state.way = pick;
            way = plan.ways[pick];
            state.stuck = 0;
            state.sampleAt = 0;
          } else if (pick < 0 && state.stuck >= Tuning.SIEGE_STUCK_TICKS) {
            state.retreating = "the wall is repaired as fast as it is broken and there is no other way in";
            SquadBrain.say(state, `withdrawing: ${state.retreating}`);
          } else {
            state.sampleAt = state.tick;
            state.sampleHits = now;
          }
        }
      }

      // The creep the defender will hit next: the one a defender who
      // counts would choose, else the one hit last, else the most exposed.
      const exposed = mine.filter((u) => SquadBrain.threat(battle, u) > 0);
      const struck = exposed.find((u) => u.id === state.struck);
      // A defender seen to stay on one creep is believed over the guess.
      const target = ((state.run ?? 0) >= 2 ? struck : undefined) ?? Playbooks.focus(battle, side === 0 ? 1 : 0) ?? struck ?? exposed.sort((a, b) => SquadBrain.threat(battle, b) - SquadBrain.threat(battle, a))[0];

      // The stop rule.
      let closeUp: Unit | undefined; // the struck creep, while it falls back to its healers
      if (!state.retreating && !state.done) {
        // Judged on the creep that really was hit, where one was.
        const judged = (worst > 0 ? struck : undefined) ?? target;
        if (judged) {
          const taken = BattleSim.taken(judged, SquadBrain.threat(battle, judged));
          const healing = SquadBrain.healingOn(mine, judged);
          // Defenders who came out and stand in the open in our ranged
          // fighters' reach will be dead in a few ticks. If healing covers
          // everything else and the creep they hit lasts longer than
          // they do, the squad holds and shoots them down.
          const guns = mine.filter((u) => BattleSim.parts(u, "ranged") > 0);
          const prey = battle.units.filter((f) => f.side !== side && BattleSim.range(f, judged) <= 3 && battle.ramparts[f.x * 50 + f.y]?.side !== f.side && guns.some((g) => BattleSim.range(g, f) <= 3));
          let holds = false;
          if (prey.length > 0 && taken > healing) {
            const dps = guns.filter((g) => prey.some((f) => BattleSim.range(g, f) <= 3)).reduce((sum, g) => sum + BattleSim.parts(g, "ranged") * 10, 0);
            const mended = prey.reduce((sum, f) => sum + SquadBrain.healingOn(battle.units.filter((u) => u.side === f.side), f), 0);
            const killTicks = dps > mended ? prey.reduce((sum, f) => sum + f.hits, 0) / (dps - mended) : Infinity;
            const rest = BattleSim.taken(judged, SquadBrain.threat(battle, judged, new Set(prey.map((f) => f.id))));
            holds = rest <= healing && judged.hits / (taken - healing) > killTicks * Tuning.SIEGE_HOLD_MARGIN + 1;
            // An estimate: healing we cannot see may keep them alive. So
            // the squad holds on this ground for a limited time only.
            state.held = holds ? (state.held ?? 0) + 1 : 0;
            if (state.held > Math.max(Tuning.SIEGE_SORTIE_TICKS, Math.ceil(killTicks * 2))) holds = false;
          } else state.held = 0;
          // Healers that would cover the damage are close, only not
          // beside the creep yet (it ran ahead, or they are still coming
          // up from the border). That is a squad out of shape, not one
          // that is too weak: the creep falls back to them, and the
          // ticks are not counted, for a limited time.
          const short = worst > 0 && healing < taken && !holds;
          const could = mine.filter((h) => BattleSim.range(h, judged) <= Tuning.SIEGE_CLOSE_RANGE).reduce((sum, h) => sum + BattleSim.parts(h, "heal") * 12, 0);
          // Not against fighters that came out and stand beside it: they
          // follow, and every tick given away there costs health.
          const chased = battle.units.some((f) => f.side !== side && BattleSim.range(f, judged) <= 1 && battle.ramparts[f.x * 50 + f.y]?.side !== f.side);
          // And only for a creep with health to spare: in self-play a
          // ranged fighter beside a rampart fighter fell from 2,580 hits
          // to nothing in five ticks of "closing up", and two more creeps
          // went the same way before the squad left.
          // (Only once the squad has settled at the wall. On arrival a
          // creep that gets there a few steps ahead of its healers dips
          // low and is mended again; calling that off cost two squads
          // their whole fight in the next replay.)
          const sound = (state.toil ?? 0) < Tuning.SIEGE_SETTLED_WORK || judged.hits >= judged.body.length * 100 * Tuning.SIEGE_CLOSE_HEALTH;
          if (short && !chased && sound && could >= taken && (state.closing ?? 0) < Tuning.SIEGE_CLOSE_TICKS) {
            state.closing = (state.closing ?? 0) + 1;
            closeUp = judged;
            if (state.closing === 1) SquadBrain.say(state, `healing in reach is ${Math.round(healing)} under ${Math.round(taken)} damage a tick, with ${Math.round(could)} close by: closing up`);
          } else if (!short) state.closing = 0;
          // Counted only while the defender really is hitting us.
          state.behind = short && !closeUp ? state.behind + 1 : 0;
          if (state.behind >= Tuning.SIEGE_BEHIND_TICKS) state.retreating = `healing has been below the ${Math.round(taken)} damage a tick for ${state.behind} ticks`;
        } else state.behind = 0;
        if (!state.retreating && healers.length < (plan.minHealers ?? 0)) state.retreating = `only ${healers.length} healer(s) left`;
        if (!state.retreating && wreckers.length === 0 && !plan.drain && !plan.more) state.retreating = plan.shoot ? "no ranged fighter left" : "no wrecker left";
        if (state.retreating) SquadBrain.say(state, `withdrawing: ${state.retreating}`);
      }

      const claimed = new Set<number>();
      const slot = (u: Unit, tiles: Tile[]): Tile | undefined => {
        let best: Tile | undefined;
        for (const t of tiles) {
          if (claimed.has(t.x * 50 + t.y)) continue;
          if (!best || BattleSim.range(u, t) < BattleSim.range(u, best)) best = t;
        }
        if (best) claimed.add(best.x * 50 + best.y);
        return best;
      };
      // Nobody walks away from the creep behind it.
      //
      // WHY: every creep of a squad walks at the same pace, so whatever
      // gap opens between two of them stays open for the whole walk. A
      // squad that came through a gap one tile wide walked on as a
      // string eight tiles long, and the defender's towers fire at
      // whoever has least healing in reach: the creep at the tail. Two
      // practice matches were lost that way, on the walk in and again
      // on the way out, where the healers were out first.
      //
      // RULE: while the squad marches as a column, and on its way out,
      // a creep takes a step toward where the squad is going only if a
      // mate that is further from there stands beside it, or none is
      // further. Then a file stays a file with no holes and a block
      // stays a block, at full pace when nobody is held up. The last
      // steps to a creep's own tile are free, and so is any step that
      // does not lead nearer. When the squad as a whole has come no
      // nearer for a few ticks the rule rests for a tick, so that odd
      // ground cannot hold it for good.
      const band = [...mine.filter((u) => made(u, "heal") || made(u, "work") || made(u, "ranged"))];
      let earlyCounted = false;
      const leashed = (u: Unit, to: Tile): boolean => {
        if (!Tuning.SIEGE_LEASH || plan.shoot || plan.drain || loose) return false;
        // Only where a squad is a file: after a jam in a narrow passage,
        // through the gap of a fallen wall, and on the way out. On open
        // ground it arrives as a block by the rules below, and holding
        // it there cost two fights in the battle model against melee
        // creeps that come out at the healers.
        if (!state.column && !leaving && !plan.file) return false;
        const anchor = leaving ? plan.retreat : wallTile;
        if (!anchor || BattleSim.range(u, to) <= Tuning.SIEGE_LEASH_FREE) return false;
        const d = BattleSim.range(u, anchor);
        // Through the one open tile of a fallen wall the ranged fighter
        // goes early. It has the least healing of its own, and left to
        // where the creeps happened to stand it went through last, two
        // tiles behind the nearest healer, and the towers took it in
        // both practice runs (690 to 1,080 a tick against 392). So once
        // the first creeps are through, the rest wait for it.
        // Leaving, the healers go last: none steps toward the way out
        // while a creep that cannot heal is further from it and not right
        // behind. In a boosted squad (`tight`) not while one is as far or
        // further at all: let go with such a creep right behind, five
        // healers filled the gap in front of the last wrecker. Whoever is
        // last walks nearest the towers, and a healer mends itself in
        // full where a wrecker five tiles behind the healers got a third.
        if (leaving && Tuning.SIEGE_COVER_WAY_OUT && made(u, "heal") && !made(u, "work") && !made(u, "ranged") && band.some((m) => (made(m, "work") || made(m, "ranged")) && (plan.tight ? BattleSim.range(m, anchor) >= d : BattleSim.range(m, anchor) > d && BattleSim.range(m, u) > 1))) return true;
        // Nor does a creep that cannot heal run ahead of them: out in
        // front of every healer it waits until one is within reach.
        // With the healers last, the first wrecker out walked two to
        // four tiles ahead and died in four practice runs of four.
        if (leaving && plan.tight && Tuning.SIEGE_WAY_OUT_REACH > 0 && (made(u, "work") || made(u, "ranged"))) {
          const plain = healers.filter((h) => !made(h, "work") && !made(h, "ranged"));
          if (plain.length > 0 && plain.every((h) => BattleSim.range(h, anchor) > d) && !plain.some((h) => BattleSim.range(h, u) <= Tuning.SIEGE_WAY_OUT_REACH)) return true;
        }
        if (Tuning.SIEGE_FIGHTER_EARLY > 0 && plan.gap && plan.file && !leaving && wallTile) {
          const gap = plan.gap;
          // Through: on the gap tile, or past it as seen from the gap
          // toward the next wall.
          const through = (m: { x: number; y: number }): boolean => (m.x === gap.x && m.y === gap.y) || (m.x - gap.x) * (wallTile.x - gap.x) + (m.y - gap.y) * (wallTile.y - gap.y) > 0;
          if (Tuning.SIEGE_GAP_ORDER) {
            // One creep a tick fits through. Left alone the three
            // healers went first and the last wrecker walked five tiles
            // behind them: struck at 750 to 1,080 a tick against 400, it
            // died in three practice runs of four. So the order is set:
            // a wrecker, a healer, then the others so that every creep
            // that cannot heal has a healer next to it in the file and
            // the last through is a healer.
            const healer = (m: Unit): boolean => made(m, "heal") && !made(m, "work") && !made(m, "ranged");
            let n = band.filter((m) => !healer(m)).length;
            let h = band.length - n;
            const head: boolean[] = []; // true: a healer's turn
            if (n > 0) {
              head.push(false);
              n -= 1;
            }
            if (h > 1 && n > 0) {
              head.push(true);
              h -= 1;
            }
            const tail: boolean[] = [];
            while (n > 0 || h > 0) {
              if (h > 0) {
                tail.push(true);
                h -= 1;
              }
              if (n > 0) {
                tail.push(false);
                n -= 1;
              }
            }
            const turns = [...head, ...tail.reverse()];
            // Who has been through stays through: deeper in, "past the
            // gap" as seen toward the wall of the moment says nothing.
            const key = gap.x * 50 + gap.y;
            if (state.early?.gap !== key) state.early = { gap: key, ticks: 0, passed: [] };
            const early = state.early;
            const passed = (early.passed ??= []);
            for (const m of band) if (through(m) && !passed.includes(m.id)) passed.push(m.id);
            const gone = (m: Unit): boolean => passed.includes(m.id);
            const turn = early.ticks > Tuning.SIEGE_GAP_ORDER_TICKS ? undefined : turns[band.filter(gone).length];
            const waiting = band.filter((m) => !gone(m) && BattleSim.range(m, gap) <= Tuning.SIEGE_GAP_ORDER_REACH);
            if (turn !== undefined && !gone(u) && waiting.some((m) => healer(m) === turn)) {
              if (healer(u) === turn) return false;
              if (!earlyCounted) {
                earlyCounted = true;
                early.ticks += 1;
              }
              if (early.ticks <= Tuning.SIEGE_GAP_ORDER_TICKS) return true;
            }
          } else {
            // Only a fighter that stands at the gap is waited for.
            const fighters = band.filter((m) => made(m, "ranged") && !made(m, "work") && !through(m) && BattleSim.range(m, gap) <= Tuning.SIEGE_FIGHTER_EARLY_REACH);
            if (fighters.length > 0) {
              if (fighters.some((f) => f.id === u.id)) return false;
              if (!through(u) && band.filter(through).length >= Tuning.SIEGE_FIGHTER_EARLY) {
                // A few ticks only: a fighter that does not take the gap
                // is not waited for under fire.
                const key = gap.x * 50 + gap.y;
                if (state.early?.gap !== key) state.early = { gap: key, ticks: 0 };
                if (!earlyCounted) {
                  earlyCounted = true;
                  state.early.ticks += 1;
                }
                if (state.early.ticks <= Tuning.SIEGE_FIGHTER_EARLY_TICKS) return true;
              }
            }
          }
        }
        const behind = band.filter((m) => m.id !== u.id && BattleSim.range(m, anchor) > d);
        return behind.length > 0 && !behind.some((m) => BattleSim.range(m, u) <= 1);
      };
      // `apart`: a step back to the healers, which is no part of the walk.
      const go = (u: Unit, order: Order, to: Tile | undefined, apart = false): void => {
        if (to && (to.x !== u.x || to.y !== u.y) && (apart || !leashed(u, to))) order.move = to;
      };

      const leaving = state.retreating !== undefined;
      const wall = way && battle.ramparts[way.wall] ? way.wall : undefined;
      const wallTile = wall !== undefined ? tileOf(wall) : undefined;
      // How far the squad as a whole still has to go, and since when
      // that has not shrunk: what lets the leash rest.
      const anchorNow = leaving ? plan.retreat : wallTile;
      const far = anchorNow ? band.reduce((sum, m) => sum + BattleSim.range(m, anchorNow), 0) : 0;
      if (!state.leash || far < state.leash.far || state.leash.leaving !== leaving || state.leash.wall !== wall) state.leash = { far, at: state.tick, leaving, wall };
      const loose = state.tick - state.leash.at >= Tuning.SIEGE_JAM_TICKS;
      if (loose) state.leash.at = state.tick;

      // The wreckers lead and take the fire: nobody else may be nearer
      // to its place than the furthest wrecker is to its own. Their
      // tiles are claimed first.
      const wreckerSlot: Record<string, Tile | undefined> = {};
      let wreckersLag = 0;
      let wreckersLead = Infinity;
      if (way && !state.done && !leaving) {
        const fit = (w: Unit): boolean => !state.resting[w.id] && w.hits >= w.body.length * 100 * Tuning.SIEGE_SWAP_BELOW;
        // A wrecker keeps the front tile it was first given at this
        // wall. Handed out afresh every tick, nearest first in the order
        // the creeps happen to be listed, a wrecker one step away was
        // given the tile its neighbour was working on and the neighbour
        // the next one: each then waited for the other, and one wrecker
        // of three worked (practice match). Remembered by the tile, not
        // by where a creep stands: one that only passes over a front
        // tile on its way must not take it.
        if (state.posts?.wall !== way.wall) state.posts = { wall: way.wall, of: {} };
        const posts = state.posts.of;
        for (const id of Object.keys(posts)) if (!wreckers.some((w) => w.id === id)) delete posts[id];
        for (const w of wreckers) {
          const k = posts[w.id];
          if (k === undefined || !fit(w) || !way.stand.some((t) => t.x * 50 + t.y === k)) continue;
          wreckerSlot[w.id] = { x: Math.floor(k / 50), y: k % 50 };
          claimed.add(k);
        }
        // A tile kept for a wrecker that is resting is free meanwhile.
        const held = new Set(Object.values(posts));
        for (const w of wreckers) {
          if (!fit(w)) continue;
          if (!wreckerSlot[w.id]) {
            const free = way.stand.filter((t) => !held.has(t.x * 50 + t.y));
            wreckerSlot[w.id] = slot(w, free) ?? slot(w, way.stand);
            const got = wreckerSlot[w.id];
            if (got && !held.has(got.x * 50 + got.y)) {
              posts[w.id] = got.x * 50 + got.y;
              held.add(posts[w.id]);
            }
          }
          const to = wreckerSlot[w.id];
          if (to) wreckersLag = Math.max(wreckersLag, BattleSim.range(w, to));
          if (to) wreckersLead = Math.min(wreckersLead, BattleSim.range(w, to));
        }
      }
      // Waiting for the wreckers must not hold them up. Where the way is
      // one tile wide, healers nearer to their places than the wreckers
      // stood in it and waited for wreckers who could not pass: nine
      // creeps stood 250 ticks at a gap they had just broken (self-play).
      // So when the wreckers have come no nearer for a few ticks, nobody
      // waits for them until they do.
      if (!Number.isFinite(wreckersLead)) wreckersLead = 0;
      if (wreckersLag <= 1 || leaving) delete state.lag;
      else if (!state.lag || wreckersLag < state.lag.n) state.lag = { n: wreckersLag, at: state.tick };
      const jammed = state.lag !== undefined && state.tick - state.lag.at >= Tuning.SIEGE_JAM_TICKS;
      // A squad in a passage one tile wide is a column, as long as it has
      // creeps, and cannot be shorter. "Not nearer than the furthest"
      // can never hold there: each kind stood waiting for the other's
      // rear, and letting go for a moment at each jam only made it creep
      // (self-play: 25 ticks under two towers, 6 tiles from the wall, no
      // blow struck). So after the first jam the squad marches as a
      // column until its wreckers are at the wall: a column's length of
      // difference is allowed, a wrecker stays at the head, and what
      // keeps a healer with every wrecker is the wrecker's own rule below.
      // In the open nothing jams and the squad arrives as one block, as
      // before.
      if (jammed) state.column = true;
      if (wreckersLag <= 1 || leaving) delete state.column;
      const column = state.column ? Tuning.SIEGE_COLUMN_SHARE * mine.length : 0;
      const behind = (u: Unit, to: Tile | undefined): boolean => !to || leaving || jammed || (BattleSim.range(u, to) + column >= wreckersLag && (column === 0 || BattleSim.range(u, to) >= wreckersLead));

      // Healers next, so the wreckers know how far behind they are.
      const healerSlot: Record<string, Tile | undefined> = {};
      let healersLag = 0;
      // The support tiles that touch most front tiles are used first, so
      // every front creep has healers next to it.
      const touching = (t: Tile, others: Tile[]): number => others.filter((o) => BattleSim.range(t, o) === 1).length;
      const healTiles = way ? [...way.support].sort((a, b) => touching(b, way.stand) - touching(a, way.stand)).slice(0, Math.max(healers.length, 1)) : [];
      // A free tile that touches most of the given posts and is not in
      // front of the wreckers: for whoever has no post of its own.
      // A front creep that steps back to be healed, and a ranged fighter
      // hit two ticks running with a defender beside it in a rampart,
      // take a tile out of such a defender's reach, while one is free: seen in self-play, it stood beside such a rampart for
      // twelve ticks, lost more than the squad healed, and the whole
      // squad left for it. (Not for a defender merely passing through a
      // rampart on its way out: stepping aside for those breaks the
      // squad's shape.)
      // Only those in a rampart: one in the open follows, and stepping
      // away from it only breaks the squad's shape.
      const blades = foes.filter((f) => BattleSim.parts(f, "attack") > 0 && battle.ramparts[f.x * 50 + f.y]?.side === f.side);
      const besidePosts = (posts: Tile[], safe = false): Tile | undefined => {
        if (!way) return undefined;
        const busy = new Set<number>([...way.stand, ...posts].map((t) => t.x * 50 + t.y));
        let place: Tile | undefined;
        let bestScore = -1;
        for (const p of posts) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const t = { x: p.x + dx, y: p.y + dy };
              const k = t.x * 50 + t.y;
              if (busy.has(k) || claimed.has(k) || battle.ramparts[k] || battle.blocked?.(t.x, t.y) || t.x < 1 || t.y < 1 || t.x > 48 || t.y > 48) continue;
              if (wallTile && BattleSim.range(t, wallTile) <= 1) continue;
              if (safe && blades.some((f) => BattleSim.range(f, t) <= 1)) continue;
              const score = touching(t, posts) * 10 - (wallTile ? BattleSim.range(t, wallTile) : 0);
              if (score > bestScore) {
                bestScore = score;
                place = t;
              }
            }
          }
        }
        if (!place && safe && blades.length > 0) return besidePosts(posts, false);
        if (place) claimed.add(place.x * 50 + place.y);
        return place;
      };
      for (const h of healers) {
        healerSlot[h.id] = leaving ? plan.retreat : way ? slot(h, healTiles) : plan.drain ? slot(h, plan.drain) : plan.retreat;
      }
      // More healers than support tiles: the rest stand behind the others.
      // A healer left where it was is out of everybody's reach.
      for (const h of healers) {
        if (healerSlot[h.id] || !way || leaving) continue;
        healerSlot[h.id] = besidePosts(Object.values(healerSlot).filter((t): t is Tile => t !== undefined));
      }
      for (const h of healers) {
        const to = healerSlot[h.id];
        if (to) healersLag = Math.max(healersLag, BattleSim.range(h, to));
      }

      for (const w of wreckers) {
        const order: Order = {};
        const full = w.body.length * 100;
        if (w.hits < full * Tuning.SIEGE_SWAP_BELOW) state.resting[w.id] = true;
        else if (w.hits >= full * Tuning.SIEGE_SWAP_BACK) delete state.resting[w.id];
        // A hurt front creep steps back behind the healers, where they
        // reach it, not all the way to where the squad came in.
        if (leaving) go(w, order, plan.retreat);
        else if (closeUp?.id === w.id) {
          // One step from its own tile at the wall, with a healer beside
          // that tile, the tile is the nearest place by the healers. A
          // wrecker sent round a mate to its tile was called back from
          // the last step every other tick, and stood struck between
          // the two for good.
          const own = way && !state.done ? wreckerSlot[w.id] : undefined;
          const near = own !== undefined && BattleSim.range(w, own) <= 1 && healers.some((h) => BattleSim.range(h, own) <= 1);
          go(w, order, near ? own : (besidePosts(healers.filter((h) => BattleSim.range(h, w) > 1), true) ?? plan.retreat), true);
        }
        else if (state.resting[w.id]) go(w, order, besidePosts(Object.values(healerSlot).filter((t): t is Tile => t !== undefined), true) ?? plan.retreat, true);
        else if (way && !state.done) {
          const to = wreckerSlot[w.id] ?? slot(w, way.stand);
          // Arrive as one block: never further ahead than the healers.
          // And never a step ahead of every healer: the towers fire at
          // whoever leads, and healing from a distance is a third. It
          // waits for a healer that is close behind to come up.
          // A healer already standing beside the tile it goes to counts
          // too. Without that, two creeps in a strip one tile wide kept
          // changing places: the one in front waited for the healer
          // behind them both, the one behind stepped up past it, and
          // the next tick it was the other way round. Two wreckers and a
          // healer stood so for 216 ticks while one wrecker worked
          // (practice match), with two healers waiting at the wall.
          // So does, in a column, a wrecker beside it that has a healer
          // beside it: in a file of two wreckers with the healers behind,
          // the first has no healer next to it and never will while it
          // waits. (Not on open ground: there it turned a fight in the
          // battle model.)
          const linked = state.column === true && wreckers.some((o) => o.id !== w.id && BattleSim.range(o, w) <= 1 && healers.some((h) => BattleSim.range(h, o) <= 1));
          const beside = linked || healers.some((h) => BattleSim.range(w, h) <= 1) || (to !== undefined && healers.some((h) => BattleSim.range(h, to) <= 1));
          // Only a healer that is behind it is waited for: one that is
          // ahead waits for the wrecker itself, and both would stand still.
          const coming = to !== undefined && healers.some((h) => BattleSim.range(w, h) <= 3 && BattleSim.range(h, to) > BattleSim.range(w, to));
          const exposed = battle.towers.some((t) => t.side !== side && (t.energy ?? 10) >= 10);
          if (to && (plan.shoot || (BattleSim.range(w, to) + 1 + column >= healersLag && (beside || !coming || !exposed)))) go(w, order, to);
        }
        // A defender who steps into the open in reach is shot first.
        const open = plan.shoot ? foes.filter((f) => BattleSim.range(w, f) <= 3 && battle.ramparts[f.x * 50 + f.y]?.side !== f.side).sort((p, q) => p.hits - q.hits)[0] : undefined;
        if (open) order.ranged = open.id;
        else if (wall !== undefined && wallTile && BattleSim.range(w, wallTile) <= reach && !leaving) {
          order.wreck = wall;
          state.worked = (state.worked ?? 0) + (plan.shoot ? BattleSim.parts(w, "ranged") * 10 : BattleSim.parts(w, "work") * 50);
          state.toil = (state.toil ?? 0) + 1;
        }
        orders.units[w.id] = order;
      }

      // Wreckers that came along with a squad now shooting from a distance
      // wait where the squad came in: a tile beside the healers may be
      // next to a rampart, and no tower fires where this is tried.
      if (plan.shoot) {
        for (const u of mine.filter((m) => made(m, "work"))) {
          const order: Order = {};
          go(u, order, plan.retreat);
          orders.units[u.id] = order;
        }
      }

      // Healing: what each creep is short of, the coming hit included.
      const need: Record<string, number> = {};
      for (const u of mine) need[u.id] = u.body.length * 100 - u.hits;
      if (target) need[target.id] += BattleSim.taken(target, SquadBrain.threat(battle, target));
      const give = (h: Unit, order: Order): void => {
        let best: Unit | undefined;
        let bestGain = 0;
        for (const u of mine) {
          const r = BattleSim.range(h, u);
          if (r > 3 || need[u.id] <= 0) continue;
          const gain = Math.min(need[u.id], BattleSim.parts(h, "heal") * (r <= 1 ? 12 : 4));
          if (gain > bestGain) {
            bestGain = gain;
            best = u;
          }
        }
        if (best) {
          order.heal = best.id;
          need[best.id] -= bestGain;
        }
      };
      // Healers keep their place. A hurt creep that runs is not followed.
      for (const h of healers) {
        const order: Order = {};
        // A squad that shoots from a distance walks on safe ground that
        // is often one tile wide; waiting for each other there, healers
        // and fighters only keep changing places. Each goes to its tile.
        if (plan.shoot || behind(h, healerSlot[h.id])) go(h, order, healerSlot[h.id]);
        give(h, order);
        orders.units[h.id] = order;
      }

      // Ranged fighters: whoever stands in the open in reach, weakest
      // first; else the wall. They heal what is next to them.
      for (const s of shooters) {
        const order: Order = {};
        // Behind the healers, on the free tile that touches most of them:
        // the defender fires at whoever stands apart.
        let place: Tile | undefined = leaving || !way ? plan.retreat : undefined;
        if (!place && wallTile) {
          // Once struck from a rampart it keeps out of such reach for as
          // long as a defender stands in one: healed, it walked straight
          // back beside the same rampart (self-play).
          if (state.struck === s.id && (state.run ?? 0) >= 2 && blades.some((f) => BattleSim.range(f, s) <= 1)) (state.wary ??= {})[s.id] = true;
          if (blades.length === 0 && state.wary) delete state.wary[s.id];
          place = besidePosts(Object.values(healerSlot).filter((t): t is Tile => t !== undefined), state.wary?.[s.id] === true);
          if (!place) place = slot(s, way.support);
        }
        // Never nearer to the wall than the leading wrecker while the
        // squad walks as a column or closes up. Once the wreckers stall,
        // nobody waits for them, and in self-play the ranged fighter
        // then walked three tiles ahead, took both towers alone with
        // the healers out of reach, and the squad left before a wrecker
        // had touched the wall. On open ground it waits already.
        const headGap = wallTile ? Math.min(Infinity, ...wreckers.filter((w) => wreckerSlot[w.id]).map((w) => BattleSim.range(w, wallTile))) : Infinity;
        const leads = (state.column === true || ((state.closing ?? 0) > 0 && wreckersLag > 1)) && wallTile !== undefined && !leaving && Number.isFinite(headGap) && BattleSim.range(s, wallTile) < headGap;
        if (leads) {
          /* waits for the head of the column */
        } else if (place && behind(s, place)) go(s, order, place);
        else if (place) {
          /* waits for the wreckers */
        }
        else if (wallTile && BattleSim.range(s, wallTile) > 3) go(s, order, wallTile);
        const open = foes.filter((f) => BattleSim.range(s, f) <= 3 && battle.ramparts[f.x * 50 + f.y]?.side !== f.side).sort((a, b) => a.hits - b.hits)[0];
        // A blocker or defender in the open near our wall, just out of
        // reach, is walked up to. Nothing further off is chased, and a
        // creep without weapons only when it stands close to the squad
        // (a blocker): with the next wall thirteen tiles inside, a ranged
        // fighter ran through the gap alone after a hauler beside that
        // wall and died (self-play).
        const near = open ? undefined : foes.filter((f) => battle.ramparts[f.x * 50 + f.y]?.side !== f.side && wallTile !== undefined && BattleSim.range(f, wallTile) <= 5 && (BattleSim.parts(f, "attack") + BattleSim.parts(f, "ranged") > 0 || mine.some((u) => BattleSim.range(u, f) <= Tuning.SIEGE_STEP_UP_RANGE))).sort((a, b) => BattleSim.range(s, a) - BattleSim.range(s, b))[0];
        if (near && !leaving && !leads) order.move = near;
        if (open) order.ranged = open.id;
        else if (wall !== undefined && wallTile && BattleSim.range(s, wallTile) <= 3 && !leaving) {
          order.wreck = wall;
          state.worked = (state.worked ?? 0) + BattleSim.parts(s, "ranged") * 10;
        }
        const beside = mine.filter((u) => BattleSim.range(s, u) <= 1 && need[u.id] > 0).sort((a, b) => need[b.id] - need[a.id])[0];
        if (beside && BattleSim.parts(s, "heal") > 0) {
          order.heal = beside.id;
          need[beside.id] -= BattleSim.parts(s, "heal") * 12;
        }
        orders.units[s.id] = order;
      }
      return orders;
    };
  }
}
