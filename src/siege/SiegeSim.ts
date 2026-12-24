import { Battle, BattleSim, Orders, Outcome, Part, Policy, Unit } from "../combat/BattleSim";
import { Playbooks } from "../combat/Playbooks";
import { Arsenal, SiegeBody, Tier } from "./Arsenal";
import { Tile } from "./EntryScore";
import { SquadBrain, SquadPlan, SquadState } from "./SquadBrain";

// Plays a siege ahead in the battle model: our squad, steered by
// SquadBrain, against a defender. Used by tests now, and meant as the
// last check before a real squad is made.
export class SiegeSim {
  static readonly TOUGH = [1, 0.7, 0.5, 0.3] as const;

  // A creep of the battle model from a siege body. TOUGH goes in front,
  // HEAL and MOVE last, since parts are lost from the front.
  static unit(id: string, side: 0 | 1, at: Tile, body: SiegeBody, tier: Tier, life?: number): Unit {
    const parts: Part[] = [];
    const add = (kind: Part, n: number): void => {
      for (let i = 0; i < n; i++) parts.push(kind);
    };
    add("tough", body.tough);
    add("work", body.work);
    add("ranged", body.ranged);
    add("move", body.move);
    add("heal", body.heal);
    const unit: Unit = { id, side, x: at.x, y: at.y, body: parts, hits: parts.length * 100 };
    if (tier > 0) {
      unit.boost = { work: tier + 1, ranged: tier + 1, heal: tier + 1, move: tier + 1 };
      unit.tough = SiegeSim.TOUGH[tier];
    }
    if (life !== undefined) unit.life = life;
    return unit;
  }

  // A squad standing in a block around a tile.
  static squad(arsenal: Arsenal, count: { wreckers: number; healers: number; ranged: number }, around: Tile, side: 0 | 1 = 1, life?: number): Unit[] {
    const units: Unit[] = [];
    let n = 0;
    const place = (): Tile => {
      const t = { x: around.x + (n % 3) - 1, y: around.y + Math.floor(n / 3) - 1 };
      n++;
      return t;
    };
    for (let i = 0; i < count.wreckers; i++) units.push(SiegeSim.unit(`wrecker${i}`, side, place(), arsenal.wrecker, arsenal.tier, life));
    for (let i = 0; i < count.healers; i++) units.push(SiegeSim.unit(`healer${i}`, side, place(), arsenal.healer, arsenal.tier, life));
    for (let i = 0; i < count.ranged; i++) units.push(SiegeSim.unit(`ranged${i}`, side, place(), arsenal.ranged, arsenal.tier, life));
    return units;
  }

  // A defender that does not spare energy: its towers fire every tick,
  // at the creep that dies soonest, else at the nearest. With `repair`
  // its towers mend that wall instead whenever they cannot kill.
  // Its creeps hold their ramparts as in Playbooks.garrison.
  static defender(opts: { repair?: () => number | undefined } = {}): Policy {
    return (battle, side) => {
      const orders: Orders = Playbooks.garrison(battle, side);
      const towers = battle.towers.filter((t) => t.side === side);
      const kill = Playbooks.focus(battle, side);
      const fix = opts.repair?.();
      orders.repairs = towers.map(() => (kill === undefined && fix !== undefined && battle.ramparts[fix] ? fix : undefined));
      orders.towers = towers.map((t) => {
        if (kill) return kill.id;
        let near: Unit | undefined;
        for (const u of battle.units) if (u.side !== side && battle.ramparts[u.x * 50 + u.y]?.side !== u.side && (!near || BattleSim.range(t, u) < BattleSim.range(t, near))) near = u;
        return near?.id;
      });
      return orders;
    };
  }

  // Our squad is side 1, the defender side 0. Ends when the squad's wall
  // is broken, the squad has withdrawn out of every tower's best range
  // and stands at its retreat point, a side is gone, or time is up.
  static play(start: Battle, plan: SquadPlan, defender: Policy, most: number): { outcome: Outcome; state: SquadState; battle: Battle } {
    const battle: Battle = {
      ...start,
      units: start.units.map((u) => ({ ...u })),
      towers: start.towers.map((t) => ({ ...t })),
      ramparts: Object.fromEntries(Object.entries(start.ramparts).map(([k, r]) => [k, { ...r }])),
    };
    const state = SquadBrain.start();
    const brain = SquadBrain.policy(plan, state);
    const worth: [number, number] = [0, 0];
    for (const u of battle.units) worth[u.side] += BattleSim.cost(u);
    let ticks = 0;
    const ours = (): Unit[] => battle.units.filter((u) => u.side === 1);
    while (ticks < most && ours().length > 0 && !state.done) {
      if (state.retreating && ours().every((u) => BattleSim.range(u, plan.retreat) <= 2)) break;
      BattleSim.step(battle, [defender, brain]);
      ticks++;
    }
    const lost: [number, number] = [worth[0], worth[1]];
    for (const u of battle.units) lost[u.side] -= BattleSim.cost(u);
    const left: [number, number] = [battle.units.filter((u) => u.side === 0).length, ours().length];
    return { outcome: { ticks, left, lost, breached: state.done === true, winner: undefined }, state, battle };
  }
}
