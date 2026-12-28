import { Battle, BattleSim, Order, Orders, Policy, Unit } from "./BattleSim";

// Ways of playing a side in the battle model. Each is a named rule for
// giving all of a side's units their orders in one tick, so the units
// act as a group: they agree on one target before anybody shoots.
//
// The enemy is played by the habit seen of that player (`Habit`), and
// by the worst case for us where nothing has been seen.
export type Habit = "hold" | "chase" | "kite" | "siege" | "dodge";

export class Playbooks {
  // The target a side should all hit: the one that dies soonest under
  // everything that can reach it now, after the healing it can get.
  // Nothing when no target would lose health: then shooting is wasted.
  static focus(battle: Battle, side: 0 | 1): Unit | undefined {
    const mine = battle.units.filter((u) => u.side === side);
    const theirs = battle.units.filter((u) => u.side !== side);
    let best: Unit | undefined;
    let bestTicks = Infinity;
    for (const t of theirs) {
      const cover = battle.ramparts[t.x * 50 + t.y];
      if (cover && cover.side === t.side) continue;
      let dealt = 0;
      for (const u of mine) {
        const r = BattleSim.range(u, t);
        if (r <= 1 && BattleSim.parts(u, "attack") > 0) dealt += BattleSim.parts(u, "attack") * 30;
        if (r <= 3) dealt += BattleSim.parts(u, "ranged") * 10;
      }
      for (const tower of battle.towers) if (tower.side === side) dealt += BattleSim.towerDamage(BattleSim.range(tower, t)) * (side === 0 ? (battle.towerShare ?? 1) : 1);
      let healed = 0;
      for (const h of theirs) {
        const r = BattleSim.range(h, t);
        if (r <= 1) healed += BattleSim.parts(h, "heal") * 12;
        else if (r <= 3) healed += BattleSim.parts(h, "heal") * 4;
      }
      const net = dealt - healed;
      if (net <= 0) continue;
      const ticks = t.hits / net;
      if (ticks < bestTicks) {
        bestTicks = ticks;
        best = t;
      }
    }
    return best;
  }

  private static nearest(from: Unit, among: Unit[]): Unit | undefined {
    let best: Unit | undefined;
    for (const u of among) if (!best || BattleSim.range(from, u) < BattleSim.range(from, best)) best = u;
    return best;
  }

  // Healing: the most hurt friend in reach, itself included.
  // Can this unit no longer step every tick on the battle's ground?
  static slowed(battle: Battle, unit: Unit): boolean {
    return battle.ground !== undefined && BattleSim.weight(unit) * battle.ground > 2 * BattleSim.parts(unit, "move");
  }

  private static patient(unit: Unit, friends: Unit[]): Unit | undefined {
    let best: Unit | undefined;
    for (const f of friends) {
      if (BattleSim.range(unit, f) > 3 || f.hits >= f.body.length * 100) continue;
      if (!best || f.body.length * 100 - f.hits > best.body.length * 100 - best.hits) best = f;
    }
    return best;
  }

  private static fire(unit: Unit, order: Order, target: Unit | undefined, foes: Unit[]): void {
    const shot = target && BattleSim.range(unit, target) <= 3 ? target : foes.filter((f) => BattleSim.range(unit, f) <= 3)[0];
    if (shot && BattleSim.parts(unit, "ranged") > 0) order.ranged = shot.id;
    const beside = target && BattleSim.range(unit, target) <= 1 ? target : foes.filter((f) => BattleSim.range(unit, f) <= 1)[0];
    if (beside && BattleSim.parts(unit, "attack") > 0 && order.heal === undefined) order.attack = beside.id;
  }

  // Defenders that never leave cover: each goes along the wall to the
  // free rampart nearest the enemy (close fighters choose first), all
  // fire at the focus target with the towers, and they hold fire when
  // nothing would lose health.
  static garrison: Policy = (battle, side) => {
    const orders: Orders = { units: {}, towers: [] };
    const target = Playbooks.focus(battle, side);
    const foes = battle.units.filter((u) => u.side !== side);
    const fighters = foes.filter((f) => BattleSim.parts(f, "work") + BattleSim.parts(f, "attack") + BattleSim.parts(f, "ranged") > 0);
    const posts = Object.entries(battle.ramparts)
      .filter(([, r]) => r.side === side)
      .map(([k]) => ({ key: Number(k), x: Math.floor(Number(k) / 50), y: Number(k) % 50 }));
    const taken = new Set<number>();
    const mine = battle.units.filter((u) => u.side === side).sort((a, b) => BattleSim.parts(b, "attack") - BattleSim.parts(a, "attack"));
    for (const u of mine) {
      const order: Order = {};
      if (target) Playbooks.fire(u, order, target, []);
      const foe = Playbooks.nearest(u, fighters.length > 0 ? fighters : foes);
      if (foe && posts.length > 0) {
        let post: { key: number; x: number; y: number } | undefined;
        for (const p of posts) {
          if (taken.has(p.key)) continue;
          if (!post || BattleSim.range(p, foe) * 100 + BattleSim.range(p, u) < BattleSim.range(post, foe) * 100 + BattleSim.range(post, u)) post = p;
        }
        if (post) {
          taken.add(post.key);
          if (post.x !== u.x || post.y !== u.y) order.move = post;
        }
      }
      orders.units[u.id] = order;
    }
    orders.towers = battle.towers.filter((t) => t.side === side).map(() => target?.id);
    return orders;
  };

  // The enemy, by habit. Every habit heals the most hurt friend in reach
  // and shoots what it can.
  static enemy(habit: Habit, retreatAt = 0): Policy {
    return (battle, side) => {
      const orders: Orders = { units: {}, towers: [] };
      const friends = battle.units.filter((u) => u.side === side);
      const foes = battle.units.filter((u) => u.side !== side);
      const open = foes.filter((f) => battle.ramparts[f.x * 50 + f.y]?.side !== f.side);
      const walls = Object.entries(battle.ramparts)
        .filter(([, r]) => r.side !== side)
        .map(([k]) => ({ key: Number(k), x: Math.floor(Number(k) / 50), y: Number(k) % 50 }));
      const target = Playbooks.focus(battle, side);
      // One rampart for the whole force: the weakest, and of those the
      // nearest to its first wall-breaker.
      const lead = friends.find((f) => BattleSim.parts(f, "work") + BattleSim.parts(f, "attack") > 0) ?? friends[0];
      const weakest = lead ? walls.sort((a, b) => battle.ramparts[a.key].hits - battle.ramparts[b.key].hits || BattleSim.range(lead, a) - BattleSim.range(lead, b))[0] : undefined;
      for (const u of friends) {
        const order: Order = {};
        const hurt = Playbooks.patient(u, friends);
        if (hurt && BattleSim.parts(u, "heal") > 0) order.heal = hurt.id;
        Playbooks.fire(u, order, target, open);
        // A fighter with HEAL parts of its own strikes when a foe is
        // beside it and heals when none is: the game allows one of the
        // two a tick, and out of reach the heal costs nothing.
        if (order.heal !== undefined && BattleSim.parts(u, "attack") > 0 && BattleSim.parts(u, "attack") * 30 >= BattleSim.parts(u, "heal") * 12) {
          const beside = target && BattleSim.range(u, target) <= 1 ? target : open.find((f) => BattleSim.range(u, f) <= 1);
          if (beside) {
            delete order.heal;
            order.attack = beside.id;
          }
        }
        const fighter = BattleSim.parts(u, "attack") + BattleSim.parts(u, "ranged") + BattleSim.parts(u, "work") > 0;
        const foe = Playbooks.nearest(u, open.length > 0 ? open : foes);
        if (retreatAt > 0 && u.hits < u.body.length * 100 * retreatAt && foe) {
          order.move = { x: u.x + (u.x - foe.x) * 5, y: u.y + (u.y - foe.y) * 5 };
        } else if (habit === "siege" && weakest) {
          // Wall-breakers go for that rampart; the rest keep by them.
          const reach = BattleSim.parts(u, "work") + BattleSim.parts(u, "attack") > 0 ? 1 : 3;
          if (fighter && !order.attack && !order.ranged && BattleSim.range(u, weakest) <= reach) order.wreck = weakest.key;
          if (fighter && BattleSim.range(u, weakest) > reach) order.move = weakest;
          if (!fighter) {
            const near = Playbooks.nearest(u, friends.filter((f) => f.id !== u.id && BattleSim.parts(f, "work") + BattleSim.parts(f, "attack") > 0));
            if (near && BattleSim.range(u, near) > 1) order.move = near;
          }
        } else if (habit === "chase" && foe) {
          if (BattleSim.range(u, foe) > (BattleSim.parts(u, "attack") > 0 ? 1 : 3)) order.move = foe;
        } else if (habit === "dodge" && foe) {
          // Reacts to a slowed enemy: keeps out of reach of a close
          // fighter that can no longer step every tick, shooting it
          // from range 3 if it can, and goes for the others first.
          const armed = (f: Unit): boolean => BattleSim.parts(f, "attack") > 0;
          const pool = open.length > 0 ? open : foes;
          const shoots = BattleSim.parts(u, "ranged") > 0;
          // RULE: a creep that shoots and cannot strike keeps away from
          // every close fighter, slowed or not, as the game's Invaders
          // do. (Seen live: an Invader of 3 RANGED_ATTACK stayed two to
          // three tiles from a guard for 60 ticks; the guard's 6 ATTACK
          // never reached it.)
          const shy = shoots && !armed(u);
          const lame = pool.filter((f) => armed(f) && (shy || Playbooks.slowed(battle, f)));
          const prey = Playbooks.nearest(u, pool.filter((f) => !lame.includes(f)));
          const threat = Playbooks.nearest(u, lame);
          if (threat && BattleSim.range(u, threat) < (shoots ? 3 : 2) && (shoots || prey)) {
            order.move = { x: u.x + (u.x - threat.x) * 5, y: u.y + (u.y - threat.y) * 5 };
            delete order.attack;
          } else if (prey) {
            if (BattleSim.range(u, prey) > (BattleSim.parts(u, "attack") > 0 ? 1 : 3)) order.move = prey;
          } else if (threat) {
            const reach = shoots ? 3 : 1;
            if (BattleSim.range(u, threat) > reach) order.move = threat;
          }
        } else if (habit === "kite" && foe) {
          const r = BattleSim.range(u, foe);
          if (r > 3) order.move = foe;
          else if (r < 3) order.move = { x: u.x + (u.x - foe.x) * 5, y: u.y + (u.y - foe.y) * 5 };
        }
        orders.units[u.id] = order;
      }
      orders.towers = battle.towers.filter((t) => t.side === side).map(() => target?.id);
      return orders;
    };
  }
}
