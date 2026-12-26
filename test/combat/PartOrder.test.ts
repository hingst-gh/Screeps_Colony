import { appendFileSync, writeFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { Battle, BattleSim, Part, Unit } from "../../src/combat/BattleSim";
import { Habit, Playbooks } from "../../src/combat/Playbooks";
import { Bodies } from "../../src/creeps/Bodies";

new Sim("W1N1");

// The study behind the part order of fighting bodies (creeps/Bodies.ts):
// the same parts in different orders, played through whole fights with
// fatigue counted. To see the table:
//   ORDER_OUT=<file> npx vitest run test/combat/PartOrder.test.ts
const OUT = process.env.ORDER_OUT;

type Maker = (tough: number, fight: Part[], move: number) => Part[];
const rep = (p: Part, n: number): Part[] => Array(Math.max(0, n)).fill(p);
const ORDERS: Record<string, Maker> = {
  "weapons, MOVE": (t, f, m) => [...rep("tough", t), ...f, ...rep("move", m)],
  alternating: (t, f, m) => {
    const out: Part[] = rep("tough", t);
    for (let i = 0; i < Math.max(f.length, m); i++) {
      if (i < f.length) out.push(f[i]);
      if (i < m) out.push("move");
    }
    return out;
  },
  "MOVE, weapons": (t, f, m) => [...rep("tough", t), ...rep("move", m), ...f],
  "MOVE, weapons, one MOVE": (t, f, m) => [...rep("tough", t), ...rep("move", m - 1), ...f, "move"],
  "half MOVE, weapons, half MOVE": (t, f, m) => [...rep("tough", t), ...rep("move", Math.floor(m / 2)), ...f, ...rep("move", m - Math.floor(m / 2))],
  "weapons, MOVE, one weapon": (t, f, m) => [...rep("tough", t), ...f.slice(0, -1), ...rep("move", m), ...f.slice(-1)],
};

interface Side {
  fight: Part[];
  tough?: number;
  n: number;
  habit: Habit;
  order?: string;
}
const unit = (id: string, side: 0 | 1, x: number, y: number, body: Part[]): Unit => ({ id, side, x, y, body, hits: body.length * 100 });

function play(ours: Side[], theirs: Side[], order: string, ground: number): { win: number; dealt: number; left: number } {
  const units: Unit[] = [];
  let i = 0;
  for (const s of ours) for (let k = 0; k < s.n; k++, i++) units.push(unit(`a${i}`, 0, 22 + i, s.fight.includes("heal") ? 19 : 20, ORDERS[s.order ?? order](s.tough ?? 0, s.fight, s.fight.length + (s.tough ?? 0))));
  let j = 0;
  for (const s of theirs) for (let k = 0; k < s.n; k++, j++) units.push(unit(`b${j}`, 1, 22 + j, 30, ORDERS["weapons, MOVE"](0, s.fight, s.fight.length)));
  const battle: Battle = { units, towers: [], ramparts: {}, ground };
  const policies: [ReturnType<typeof Playbooks.enemy>, ReturnType<typeof Playbooks.enemy>] = [Playbooks.enemy(ours[0].habit, 0), Playbooks.enemy(theirs[0].habit, 0)];
  const alive = (side: number): number => battle.units.filter((u) => u.side === side).length;
  let dealt = 0;
  for (let t = 0; t < 300 && alive(0) > 0 && alive(1) > 0; t++) {
    const before = new Map(battle.units.filter((u) => u.side === 1).map((u) => [u.id, u.hits]));
    BattleSim.step(battle, policies);
    for (const [id, h] of before) dealt += Math.max(0, h - (battle.units.find((u) => u.id === id)?.hits ?? 0));
  }
  return { win: alive(1) === 0 && alive(0) > 0 ? 1 : alive(0) === 0 ? -1 : 0, dealt, left: battle.units.filter((u) => u.side === 0).reduce((s, u) => s + u.hits, 0) };
}

const A = (n: number): Part[] => rep("attack", n);
const R = (n: number): Part[] => rep("ranged", n);
const H = (n: number): Part[] => rep("heal", n);
const G = (sets: number): Part[] => [...rep("attack", 3 * sets), ...rep("ranged", sets)];
const sizes = [3, 5, 7, 10];
const healer: Side = { fight: H(5), n: 1, habit: "chase", order: "weapons, MOVE" };
const CASES: Array<{ name: string; ours: Side[]; theirs: Side[][] }> = [
  { name: "close fighters against close fighters", ours: [{ fight: A(8), n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: A(s + 2), n: 2, habit: "chase" }]) },
  { name: "close fighters against ranged that keep away", ours: [{ fight: A(8), n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: R(s), n: 2, habit: "kite" }]) },
  { name: "close fighters against ranged that stand", ours: [{ fight: A(8), n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: R(s + 3), n: 2, habit: "chase" }]) },
  { name: "guards against guards", ours: [{ fight: G(3), n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: G(Math.ceil(s / 3) + 1), n: 2, habit: "chase" }]) },
  { name: "guards against ranged that keep away", ours: [{ fight: G(3), n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: R(s), n: 2, habit: "kite" }]) },
  { name: "ranged that keep away against close fighters", ours: [{ fight: R(8), n: 2, habit: "kite" }], theirs: sizes.map((s) => [{ fight: A(s + 4), n: 2, habit: "chase" }]) },
  { name: "ranged that keep away against guards", ours: [{ fight: R(8), n: 2, habit: "kite" }], theirs: sizes.map((s) => [{ fight: G(Math.ceil(s / 2)), n: 2, habit: "chase" }]) },
  { name: "ranged against ranged, both keeping away", ours: [{ fight: R(8), n: 2, habit: "kite" }], theirs: sizes.map((s) => [{ fight: R(s + 2), n: 2, habit: "kite" }]) },
  { name: "close fighters with a healer against close fighters", ours: [{ fight: A(8), n: 2, habit: "chase" }, healer], theirs: sizes.map((s) => [{ fight: A(s + 4), n: 3, habit: "chase" }]) },
  { name: "close fighters with a healer against ranged that keep away", ours: [{ fight: A(8), n: 2, habit: "chase" }, healer], theirs: sizes.map((s) => [{ fight: R(s + 2), n: 3, habit: "kite" }]) },
  { name: "ranged with a healer, keeping away, against guards", ours: [{ fight: R(8), n: 2, habit: "kite" }, { ...healer, habit: "kite" }], theirs: sizes.map((s) => [{ fight: G(Math.ceil(s / 2)), n: 3, habit: "chase" }]) },
  { name: "close fighters with 4 TOUGH against close fighters", ours: [{ fight: A(8), tough: 4, n: 2, habit: "chase" }], theirs: sizes.map((s) => [{ fight: A(s + 3), n: 2, habit: "chase" }]) },
  { name: "the healer's own order, beside close fighters, against ranged", ours: [{ fight: H(5), n: 1, habit: "chase" }, { fight: A(8), n: 2, habit: "chase", order: "weapons, MOVE" }], theirs: sizes.map((s) => [{ fight: R(s + 2), n: 3, habit: "chase" }]) },
];

describe("the game's rules on a hurt creep's speed, in the battle model", () => {
  const still: ReturnType<typeof Playbooks.enemy> = () => ({ units: {}, towers: [] });
  const walk: ReturnType<typeof Playbooks.enemy> = (battle, side) => ({ units: Object.fromEntries(battle.units.filter((u) => u.side === side).map((u) => [u.id, { move: { x: u.x, y: 40 } }])), towers: [] });
  const steps = (body: Part[], hits: number, ground: number, ticks: number): number => {
    const battle: Battle = { units: [{ id: "a", side: 0, x: 25, y: 5, body, hits }, { id: "b", side: 1, x: 2, y: 2, body: ["move"], hits: 100 }], towers: [], ramparts: {}, ground };
    for (let t = 0; t < ticks; t++) BattleSim.step(battle, [walk, still]);
    return battle.units[0].y - 5;
  };
  it("lets a whole creep with a MOVE for every other part step every tick on plain ground, and every fifth tick in swamp", () => {
    expect(steps([...A(4), ...rep("move", 4)], 800, 2, 20)).toBe(20);
    expect(steps([...A(4), ...rep("move", 4)], 800, 10, 20)).toBe(4);
    expect(steps([...A(4), ...rep("move", 2)], 600, 1, 20)).toBe(20);
  });
  it("still counts destroyed parts as weight: weapons gone, the creep is no faster", () => {
    // MOVE in front, half of them destroyed: 4 weigh, 2 MOVE work.
    expect(steps([...rep("move", 4), ...A(4)], 600, 2, 20)).toBe(10);
    // Weapons in front, all four destroyed: they still weigh, and all MOVE work.
    expect(steps([...A(4), ...rep("move", 4)], 400, 2, 20)).toBe(20);
    // Two of four MOVE left behind destroyed weapons: half speed, not full.
    expect(steps([...A(4), ...rep("move", 4)], 200, 2, 20)).toBe(10);
  });
});

describe("the part order of fighting bodies", () => {
  it("wins most and deals most with MOVE in front and weapons behind", () => {
    if (OUT) writeFileSync(OUT, "");
    const totals: Record<string, { win: number; loss: number; dealt: number; left: number }> = {};
    for (const c of CASES) {
      if (OUT) appendFileSync(OUT, `\n== ${c.name}\n`);
      for (const order of Object.keys(ORDERS)) {
        const sum = { win: 0, loss: 0, dealt: 0, left: 0 };
        let n = 0;
        for (const ground of [1, 2, 10]) {
          for (const theirs of c.theirs) {
            const r = play(c.ours, theirs, order, ground);
            if (r.win > 0) sum.win++;
            if (r.win < 0) sum.loss++;
            sum.dealt += r.dealt;
            sum.left += r.left;
            n++;
          }
        }
        const t = (totals[order] ??= { win: 0, loss: 0, dealt: 0, left: 0 });
        t.win += sum.win;
        t.loss += sum.loss;
        t.dealt += sum.dealt;
        t.left += sum.left;
        if (OUT) appendFileSync(OUT, `${order.padEnd(30)} wins ${sum.win}/${n}, losses ${sum.loss}, damage dealt ${Math.round(sum.dealt / n)}, own hits left ${Math.round(sum.left / n)}\n`);
      }
    }
    if (OUT) {
      appendFileSync(OUT, "\n== all 156 fights\n");
      for (const [order, t] of Object.entries(totals)) appendFileSync(OUT, `${order.padEnd(30)} wins ${t.win}, losses ${t.loss}, damage dealt ${t.dealt}, own hits left ${t.left}\n`);
    }
    const best = totals["MOVE, weapons"];
    for (const [order, t] of Object.entries(totals)) {
      if (order === "MOVE, weapons") continue;
      expect(best.win).toBeGreaterThanOrEqual(t.win);
      expect(best.dealt).toBeGreaterThan(t.dealt);
      expect(best.loss).toBeLessThanOrEqual(t.loss);
    }
    expect(best.win).toBeGreaterThan(totals["weapons, MOVE"].win * 1.3);
    expect(best.win).toBeGreaterThan(totals.alternating.win);
  }, 120000);

  it("is the order every fighting body is built in: TOUGH, MOVE, weapons, RANGED_ATTACK behind ATTACK, HEAL last", () => {
    expect(Bodies.build("guard", 1420, 4)).toEqual([...Array(4).fill("tough"), ...Array(12).fill("move"), ...Array(6).fill("attack"), ...Array(2).fill("ranged_attack")]);
    expect(Bodies.build("defender", 260)).toEqual(["move", "move", "attack", "attack"]);
    expect(Bodies.build("archer", 400)).toEqual(["move", "move", "ranged_attack", "ranged_attack"]);
    expect(Bodies.build("medic", 600)).toEqual(["move", "move", "heal", "heal"]);
  });
});

// The owner's follow-up (note 0146): a creep that cannot get in reach
// does no damage at all, so does the best order depend on whether the
// squad can heal? Close fighters of 4, 8 and 12 ATTACK, one to three of
// them, alone or with a healer, against enemies that step away from a
// slowed creep ("dodge"), stand, or always keep away.
describe("part order with and without healing, against an enemy that steps away from the slowed", () => {
  const SPLIT: Maker = (t, f, m) => [...rep("tough", t), ...f.slice(0, Math.floor(f.length / 2)), ...rep("move", m), ...f.slice(Math.floor(f.length / 2))];
  const TWO: Record<string, Maker> = { "MOVE, weapons": ORDERS["MOVE, weapons"], alternating: ORDERS.alternating, "weapons, MOVE": ORDERS["weapons, MOVE"], "half weapons, MOVE, half weapons": SPLIT };
  const medic = (habit: Habit): Side => ({ fight: H(5), n: 1, habit, order: "MOVE, weapons" });
  const ENEMIES: Array<{ name: string; habit: Habit; groups: Side[][] }> = [
    { name: "ranged that step away from the slowed", habit: "dodge", groups: [3, 5, 7, 10].map((s) => [{ fight: R(s), n: 2, habit: "dodge" as Habit }]) },
    { name: "guards that step away from the slowed", habit: "dodge", groups: [1, 2, 3, 4].map((s) => [{ fight: G(s), n: 2, habit: "dodge" as Habit }]) },
    { name: "close fighters and a ranged one, stepping away", habit: "dodge", groups: [4, 6, 8, 10].map((s) => [{ fight: A(s), n: 2, habit: "dodge" as Habit }, { fight: R(s), n: 1, habit: "dodge" as Habit }]) },
    { name: "close fighters that stand and fight", habit: "chase", groups: [6, 8, 10, 12].map((s) => [{ fight: A(s), n: 2, habit: "chase" as Habit }]) },
    { name: "ranged that always keep away", habit: "kite", groups: [3, 5, 7, 10].map((s) => [{ fight: R(s), n: 2, habit: "kite" as Habit }]) },
  ];
  it("wins most with weapons on both sides of MOVE when nobody heals, and with MOVE in front beside a healer", () => {
    const saved = { ...ORDERS };
    Object.assign(ORDERS, TWO);
    const totals: Record<string, Record<string, { win: number; dealt: number }>> = { alone: {}, healed: {} };
    try {
      for (const squad of ["alone", "healed"]) {
        for (const order of Object.keys(TWO)) {
          const t = (totals[squad][order] = { win: 0, dealt: 0 });
          for (const size of [4, 8, 12]) {
            for (const n of [1, 2, 3]) {
              const ours: Side[] = [{ fight: A(size), n, habit: "chase" }, ...(squad === "healed" ? [medic("chase")] : [])];
              for (const e of ENEMIES) {
                for (const ground of [1, 2, 10]) {
                  for (const theirs of e.groups) {
                    const r = play(ours, theirs, order, ground);
                    if (r.win > 0) t.win++;
                    t.dealt += r.dealt;
                  }
                }
              }
            }
          }
        }
      }
    } finally {
      for (const k of Object.keys(ORDERS)) delete ORDERS[k];
      Object.assign(ORDERS, saved);
    }
    if (OUT) {
      appendFileSync(OUT, "\n== close fighters, 540 fights an order: wins, damage dealt\n");
      for (const [squad, rows] of Object.entries(totals)) for (const [order, t] of Object.entries(rows)) appendFileSync(OUT, `${squad.padEnd(8)} ${order.padEnd(34)} wins ${t.win}, damage dealt ${t.dealt}\n`);
    }
    const split = "half weapons, MOVE, half weapons";
    expect(totals.alone[split].win).toBeGreaterThan(totals.alone["MOVE, weapons"].win);
    expect(totals.alone[split].win).toBeGreaterThan(totals.alone["weapons, MOVE"].win);
    expect(totals.healed["MOVE, weapons"].win).toBeGreaterThan(totals.healed[split].win);
    expect(totals.healed["MOVE, weapons"].dealt).toBeGreaterThan(totals.healed[split].dealt);
  }, 240000);
});
