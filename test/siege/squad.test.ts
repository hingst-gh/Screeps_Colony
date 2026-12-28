import { describe, expect, it } from "vitest";
import { Battle, BattleSim, Unit } from "../../src/combat/BattleSim";
import { Tuning } from "../../src/config/Tuning";
import { Arsenal } from "../../src/siege/Arsenal";
import { SiegeSim } from "../../src/siege/SiegeSim";
import { SquadBrain, SquadPlan, WayIn } from "../../src/siege/SquadBrain";

// A wall along x = 25 with the defender to the east. Our squad comes
// from the west.
const key = (x: number, y: number): number => x * 50 + y;
function wallLine(hits: number): Battle["ramparts"] {
  const r: Battle["ramparts"] = {};
  for (let y = 1; y <= 48; y++) r[key(25, y)] = { side: 0, hits };
  return r;
}
const way = (y: number): WayIn => ({
  wall: key(25, y),
  stand: [{ x: 24, y: y - 1 }, { x: 24, y }, { x: 24, y: y + 1 }],
  support: [{ x: 23, y: y - 1 }, { x: 23, y }, { x: 23, y: y + 1 }, { x: 23, y: y - 2 }, { x: 23, y: y + 2 }],
});
const retreat = { x: 2, y: 25 };
const towers = (...at: Array<[number, number]>): Battle["towers"] => at.map(([x, y]) => ({ side: 0 as const, x, y }));
const fullHealth = (units: Unit[]): boolean => units.every((u) => u.hits === u.body.length * 100);

describe("siege squad in the battle model", () => {
  it("breaks a wall under one tower without losing a creep", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 4, ranged: 1 }, { x: 6, y: 25 }), towers: towers([35, 25]), ramparts: wallLine(300_000) };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 2 };
    const { outcome, state } = SiegeSim.play(battle, plan, SiegeSim.defender(), 400);
    expect(state.done).toBe(true);
    expect(outcome.left[1]).toBe(8);
    expect(outcome.lost[1]).toBe(0);
    expect(outcome.ticks).toBeLessThan(150); // 300,000 at 3,750 a tick, plus the walk
    expect(state.mended, "nobody mended the wall, and the squad measured that").toBe(0);
  });

  // Seen in self-play: the squad did 340 damage in 25 ticks and judged
  // the wall "repaired as fast as it is broken". Work that was never
  // done is not the defender's mending.
  it("does not take its own late arrival for the defender's mending", () => {
    const arsenal = Arsenal.of(5600, 0);
    const units = SiegeSim.squad(arsenal, { wreckers: 3, healers: 2, ranged: 0 }, { x: 4, y: 25 });
    // One wrecker is at the wall already; the rest have a long walk.
    const first = units.find((u) => BattleSim.parts(u, "work") > 0)!;
    first.x = 24;
    first.y = 25;
    const battle: Battle = { units, towers: [], ramparts: wallLine(3_000_000) };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 1 };
    const { state } = SiegeSim.play(battle, plan, SiegeSim.defender(), Tuning.SIEGE_RESCORE_TICKS + 4);
    expect(state.mended ?? 0, "nobody mended the wall").toBeLessThan(100);
  });

  // Seen in self-play: on the way in as a column the ranged fighter
  // passed the leading wrecker, took both towers alone three tiles
  // ahead, and the squad left before a wrecker had touched the wall.
  // (When the wreckers stall, nobody waits for them any longer.)
  it("keeps its ranged fighter behind the leading wrecker while it walks as a column", () => {
    const start = (): { battle: Battle; shooter: Unit } => {
      const units = SiegeSim.squad(Arsenal.of(5600, 0), { wreckers: 3, healers: 4, ranged: 1 }, { x: 8, y: 25 });
      const shooter = units.find((u) => BattleSim.parts(u, "ranged") > 0 && BattleSim.parts(u, "work") === 0)!;
      shooter.x = 16;
      shooter.y = 25;
      return { battle: { units, towers: towers([35, 25]), ramparts: wallLine(300_000) }, shooter };
    };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 2 };
    // The wreckers have not come nearer for a while (they wait for a
    // healer, or stand in each other's way), so nobody waits for them.
    const col = start();
    const state = { ...SquadBrain.start(), tick: 20, lag: { n: 1, at: 0 } };
    const held = SquadBrain.policy(plan, state)(col.battle, 1).units[col.shooter.id]?.move;
    expect(state.column).toBe(true);
    expect(held, "it waits for the head of the column").toBeUndefined();
  });

  // Seen in self-play: one wrecker stood at the wall while its healers
  // were still three and four tiles back, and the squad went home whole
  // after three ticks, though it had the healing for that fire.
  it("closes up instead of leaving when the healers are near but not yet beside the wrecker under fire", () => {
    const start = (): Battle => {
      const units = SiegeSim.squad(Arsenal.of(5600, 0), { wreckers: 3, healers: 4, ranged: 1 }, { x: 19, y: 25 });
      const lead = units.find((u) => BattleSim.parts(u, "work") > 0)!;
      Object.assign(lead, { x: 24, y: 25 });
      return { units, towers: towers([33, 25]), ramparts: wallLine(300_000) };
    };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 2 };
    const tuning = Tuning as unknown as { SIEGE_CLOSE_TICKS: number };
    const keep = tuning.SIEGE_CLOSE_TICKS;
    tuning.SIEGE_CLOSE_TICKS = 0;
    const before = SiegeSim.play(start(), plan, SiegeSim.defender(), 400);
    tuning.SIEGE_CLOSE_TICKS = keep;
    const now = SiegeSim.play(start(), plan, SiegeSim.defender(), 400);
    expect(before.state.retreating, "without the allowance it leaves").toMatch(/healing has been below/);
    expect(now.state.log.join(" | ")).toMatch(/closing up/);
    expect(now.state.retreating).toBeUndefined();
    expect(now.state.done).toBe(true);
    expect(now.outcome.left[1]).toBe(8);
  });

  // Seen in self-play: a creep already half dead was given the same
  // eight ticks to close up, and died in five.
  it("gives no time to close up to a creep that has little health left: those ticks count toward leaving", () => {
    const start = (hurt: boolean): { battle: Battle; lead: Unit } => {
      const units = SiegeSim.squad(Arsenal.of(5600, 0), { wreckers: 3, healers: 4, ranged: 1 }, { x: 19, y: 25 });
      const lead = units.find((u) => BattleSim.parts(u, "work") > 0)!;
      Object.assign(lead, { x: 24, y: 25 });
      if (hurt) lead.hits = lead.body.length * 100 * 0.5;
      return { battle: { units, towers: towers([33, 25]), ramparts: wallLine(300_000) }, lead };
    };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 2 };
    const run = (hurt: boolean, settled = true): string => {
      const { battle, lead } = start(hurt);
      const state = { ...SquadBrain.start(), toil: settled ? 100 : 0 };
      const brain = SquadBrain.policy(plan, state);
      // The tower hits the lead three ticks running; nobody is beside it.
      for (let i = 0; i < 3; i++) {
        brain(battle, 1);
        lead.hits -= 400;
      }
      brain(battle, 1);
      return `${state.retreating ?? "stays"} | ${state.log.join(" | ")}`;
    };
    expect(run(false)).toMatch(/^stays .*closing up/);
    expect(run(true)).toMatch(/^healing has been below/);
    // On arrival, before any work at the wall, a low dip is not a lost
    // fight: the healers are a few steps behind.
    expect(run(true, false)).toMatch(/^stays .*closing up/);
  });

  // Seen in self-play at level 6: the ranged fighter stood beside a
  // rampart with a melee defender in it, lost 130 a tick more than the
  // squad healed, and after twelve ticks the whole squad went home from
  // a wall it was breaking without a scratch.
  it("does not let healers who wait for the wreckers stand in the wreckers' way, and sends no ranged fighter after a far hauler", () => {
    const arsenal = Arsenal.of(5600, 0);
    const at = (id: string, x: number, y: number, body: typeof arsenal.wrecker): Unit => ({ ...SiegeSim.squad({ ...arsenal, wrecker: body } as typeof arsenal, { wreckers: 1, healers: 0, ranged: 0 }, { x: x + 1, y: y + 1 })[0], id });
    // A way one tile wide along y 25, rock on both sides. The healers
    // stand in it, nearer to the wall than the wreckers behind them.
    const units = [
      at("h0", 10, 25, arsenal.healer), at("h1", 9, 25, arsenal.healer),
      at("w0", 8, 25, arsenal.wrecker), at("w1", 7, 25, arsenal.wrecker),
      at("gun", 6, 25, arsenal.ranged),
    ];
    // A hauler in the open beside the wall, far from all of them.
    const hauler: Unit = { id: "hauler", side: 0, x: 23, y: 25, hits: 1000, body: [...Array<"tough">(5).fill("tough"), ...Array<"move">(5).fill("move")] };
    const battle: Battle = { units: [...units, hauler], towers: [], ramparts: wallLine(300_000), blocked: (x: number, y: number) => x < 20 && y !== 25 };
    const state = SquadBrain.start();
    const brain = SquadBrain.policy({ ways: [way(25)], retreat }, state);
    const moves = (): Record<string, boolean> => {
      const o = brain(battle, 1).units;
      return Object.fromEntries(units.map((u) => [u.id, o[u.id]?.move !== undefined]));
    };
    // At first the healers wait for the wreckers to lead.
    const first = moves();
    expect(first.w0 && first.w1, "the wreckers are sent on").toBe(true);
    expect(first.h0 || first.h1, "the healers wait").toBe(false);
    expect(first.gun, "the ranged fighter does not run after the hauler").toBe(false);
    // The wreckers cannot pass and come no nearer: after a few ticks the
    // healers go on ahead and clear the way.
    for (let i = 1; i < Tuning.SIEGE_JAM_TICKS; i++) moves();
    const later = moves();
    expect(later.h0 && later.h1, "the healers go on").toBe(true);
    // Once the wreckers have come nearer, the healers wait for them again.
    for (const id of ["w0", "w1"]) units.find((u) => u.id === id)!.x += 1;
    units.find((u) => u.id === "h0")!.x = 12;
    units.find((u) => u.id === "h1")!.x = 11;
    const after = moves();
    expect(after.h0 || after.h1, "they wait again").toBe(false);
    // A hauler close to the squad is a blocker, and is walked up to.
    hauler.x = 16;
    expect(brain(battle, 1).units.gun?.move, "a blocker close by").toBeDefined();
  });

  it("moves its ranged fighter out of reach of a defender that keeps striking it from a rampart", () => {
    const arsenal = Arsenal.of(5600, 0);
    const at = (id: string, x: number, y: number, body: typeof arsenal.wrecker): Unit => ({ ...SiegeSim.squad({ ...arsenal, wrecker: body } as typeof arsenal, { wreckers: 1, healers: 0, ranged: 0 }, { x: x + 1, y: y + 1 })[0], id });
    const units = [
      at("w0", 24, 24, arsenal.wrecker), at("w1", 24, 25, arsenal.wrecker), at("w2", 24, 26, arsenal.wrecker),
      at("h0", 23, 23, arsenal.healer), at("h1", 23, 24, arsenal.healer), at("h2", 23, 25, arsenal.healer), at("h3", 23, 26, arsenal.healer),
      at("gun", 24, 23, arsenal.ranged),
    ];
    const guard: Unit = { id: "guard", side: 0, x: 25, y: 22, hits: 2000, body: [...Array<"attack">(10).fill("attack"), ...Array<"move">(10).fill("move")] };
    // Rock behind the healers: the free tiles beside them are 24,23,
    // next to the guard's rampart, and 24,27.
    const battle: Battle = { units: [...units, guard], towers: [], ramparts: wallLine(300_000), blocked: (x: number) => x <= 22 };
    const state = SquadBrain.start();
    const brain = SquadBrain.policy({ ways: [way(25)], retreat, minHealers: 2 }, state);
    const gun = units.find((u) => u.id === "gun")!;
    expect([gun.x, gun.y]).toEqual([24, 23]);
    brain(battle, 1);
    gun.hits -= 300;
    expect(brain(battle, 1).units.gun.move, "hit once: it may be a defender passing").toBeUndefined();
    gun.hits -= 300;
    const to = brain(battle, 1).units.gun.move;
    expect(to, "hit again by the same defender: it steps aside").toBeDefined();
    expect(BattleSim.range(to!, guard)).toBeGreaterThan(1);
    expect(BattleSim.range(to!, { x: 23, y: 26 }), "still beside a healer").toBe(1);
    // Healed there, it does not walk back beside the same rampart (in
    // self-play it did, every twelve ticks).
    Object.assign(gun, to, { hits: gun.body.length * 100 });
    for (let i = 0; i < 5; i++) {
      const back = brain(battle, 1).units.gun.move;
      if (back) expect(BattleSim.range(back, guard)).toBeGreaterThan(1);
    }
    // With the defender gone from the ramparts it takes the best tile again.
    battle.units.splice(battle.units.indexOf(guard), 1);
    expect(brain(battle, 1).units.gun.move).toEqual({ x: 24, y: 23 });
    expect(state.retreating).toBeUndefined();
  });

  it("withdraws from fire it cannot heal, with every creep alive", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 6, y: 25 }), towers: towers([28, 24], [28, 25], [28, 26], [29, 25]), ramparts: wallLine(3_000_000) };
    const { outcome, state } = SiegeSim.play(battle, { ways: [way(25)], retreat, minHealers: 2 }, SiegeSim.defender(), 400);
    expect(state.done).toBeUndefined();
    expect(state.retreating).toMatch(/healing has been below/);
    expect(outcome.left[1]).toBe(7);
  });

  it("a boosted squad stands under six towers where the same squad without boosts leaves", () => {
    const six = towers([28, 23], [28, 24], [28, 25], [28, 26], [28, 27], [29, 25]);
    const count = { wreckers: 3, healers: 3, ranged: 1 };
    const plain = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 0), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(5_000_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 600);
    expect(plain.state.done).toBeUndefined();
    const boosted = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 3), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(5_000_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 600);
    expect(boosted.state.done).toBe(true);
    expect(boosted.outcome.left[1]).toBe(7);
  });

  it("changes to the other way in when the towers repair the first as fast as it breaks", () => {
    const arsenal = Arsenal.of(2300, 0); // three wreckers of 15 WORK: 2,250 a tick
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 6, y: 10 }), towers: towers([27, 9], [27, 10], [27, 11]), ramparts: wallLine(200_000), rampartMax: 200_000 };
    const plan: SquadPlan = { ways: [way(10), way(40)], retreat: { x: 2, y: 25 } };
    // Towers that only repair: they mend the wall at y = 10 by 2,400 a
    // tick, and reach the one at y = 40 with far less.
    const { state } = SiegeSim.play(battle, plan, () => ({ units: {}, towers: [], repairs: [key(25, 10), key(25, 10), key(25, 10)] }), 600);
    expect(state.log.join("\n")).toMatch(/changing the way in/);
    expect(state.way).toBe(1);
    expect(state.done).toBe(true);
  });

  it("shoots a blocker that steps into the open, and keeps its healers in place when a decoy runs", () => {
    const arsenal = Arsenal.of(5600, 0);
    const blocker: Unit = { id: "blocker", side: 0, x: 26, y: 22, body: ["move"], hits: 100 };
    const battle: Battle = { units: [...SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 22, y: 25 }), blocker], towers: [], ramparts: wallLine(100_000) };
    // The wall at 25,22 is already open, and the blocker walks into it.
    delete battle.ramparts[key(25, 22)];
    const walkIn = (b: Battle): ReturnType<ReturnType<typeof SiegeSim.defender>> => ({ units: b.units.some((u) => u.id === "blocker") ? { blocker: { move: { x: 10, y: 22 } } } : {}, towers: [] });
    const { state, battle: end } = SiegeSim.play(battle, { ways: [way(25)], retreat }, walkIn, 60);
    expect(end.units.some((u) => u.id === "blocker")).toBe(false);
    expect(state.done).toBe(true);
    // Healers ended on their support tiles, not trailing after anyone.
    for (const h of end.units.filter((u) => u.id.startsWith("healer"))) expect(h.x).toBe(23);
    expect(fullHealth(end.units)).toBe(true);
  });

  it("holds against a defender who fires at one healer the whole time, boosted or not", () => {
    const stubborn = (id: string) => (b: Battle) => ({ units: {}, towers: b.towers.map(() => id) });
    const count = { wreckers: 3, healers: 4, ranged: 1 };
    const plain = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(5600, 0), count, { x: 6, y: 25 }), towers: towers([35, 25]), ramparts: wallLine(300_000) }, { ways: [way(25)], retreat }, stubborn("healer3"), 400);
    expect(plain.state.done).toBe(true);
    expect(plain.outcome.left[1]).toBe(8);
    const six = towers([28, 23], [28, 24], [28, 25], [28, 26], [28, 27], [29, 25]);
    const boosted = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 3), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(2_000_000) }, { ways: [way(25)], retreat }, stubborn("healer0"), 600);
    expect(boosted.outcome.left[1]).toBe(8); // it breaks the wall or leaves, but loses nobody
  });

  // Melee creeps that wait behind the wall until the squad is at it, then
  // walk round the wreckers and hit the healers, with the tower on the
  // same healer. What beat the first wave of the siege on us.
  const charge = (n: number, size: number, ranged: number): ReturnType<typeof SiegeSim.play> => {
    const chargers: Unit[] = Array.from({ length: n }, (_, i) => ({ id: `charger${i}`, side: 0 as const, x: 27, y: 24 + i, body: [...Array<"attack">(size).fill("attack"), ...Array<"move">(size).fill("move")], hits: size * 200 }));
    const battle: Battle = { units: [...SiegeSim.squad(Arsenal.of(5600, 0), { wreckers: 3, healers: 4, ranged }, { x: 6, y: 25 }), ...chargers], towers: towers([35, 25]), ramparts: wallLine(300_000) };
    const sortie = (b: Battle) => {
      const foes = b.units.filter((u) => u.side === 1);
      const healers = foes.filter((u) => u.id.startsWith("healer"));
      const atWall = foes.some((u) => u.x === 24);
      const units: Record<string, { move?: { x: number; y: number }; attack?: string }> = {};
      let focus: string | undefined;
      const occupied = new Set(b.units.map((u) => key(u.x, u.y)));
      // Breadth-first to the nearest tile next to a healer; returns the first step.
      const step = (c: Unit): { to?: { x: number; y: number }; target?: Unit } => {
        const adj = healers.find((h) => BattleSim.range(c, h) <= 1);
        if (adj) return { target: adj };
        const seen = new Map<number, number>([[key(c.x, c.y), -1]]);
        const queue = [key(c.x, c.y)];
        for (let head = 0; head < queue.length; head++) {
          const k = queue[head];
          const x = Math.floor(k / 50), y = k % 50;
          if (k !== key(c.x, c.y) && healers.some((h) => BattleSim.range({ x, y }, h) <= 1)) {
            let cur = k;
            while (seen.get(cur) !== key(c.x, c.y)) cur = seen.get(cur)!;
            return { to: { x: Math.floor(cur / 50), y: cur % 50 } };
          }
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx, ny = y + dy, nk = key(nx, ny);
            if (nx < 1 || ny < 1 || nx > 48 || ny > 48 || seen.has(nk) || occupied.has(nk)) continue;
            seen.set(nk, k);
            queue.push(nk);
          }
        }
        return {};
      };
      for (const c of b.units.filter((u) => u.side === 0)) {
        if (!atWall || healers.length === 0) continue;
        const s2 = step(c);
        focus ??= (s2.target ?? healers[0]).id;
        units[c.id] = { move: s2.to, attack: s2.target?.id };
      }
      return { units, towers: b.towers.map(() => focus ?? foes[0]?.id) };
    };
    return SiegeSim.play(battle, { ways: [way(25)], retreat, minHealers: 1 }, sortie as never, 400);
  };

  it("holds and shoots down two big melee creeps that come out at its healers", () => {
    const { outcome, state } = charge(2, 20, 3);
    expect(state.retreating).toBeUndefined();
    expect(outcome.breached).toBe(true);
    expect(outcome.left).toEqual([0, 10]);
  });

  it("withdraws whole from three that are more than it can shoot down in time", () => {
    const { outcome, state } = charge(3, 25, 4);
    expect(state.retreating).toMatch(/healing has been below/);
    expect(outcome.left[1]).toBe(11);
  });

  it("gives a wrecker with no WORK part left its orders: back behind the healers, and out when the squad leaves", () => {
    const arsenal = Arsenal.of(5600, 0);
    const units = SiegeSim.squad(arsenal, { wreckers: 3, healers: 4, ranged: 0 }, { x: 22, y: 25 });
    // At the wall, at 40% of its hits: parts die from the front, so no WORK is alive.
    const hurt = units[0];
    Object.assign(hurt, { x: 24, y: 25, hits: Math.floor(hurt.body.length * 100 * 0.4) });
    expect(BattleSim.parts(hurt, "work")).toBe(0);
    const battle: Battle = { units, towers: [], ramparts: wallLine(400_000) };
    const plan: SquadPlan = { ways: [way(25)], retreat };
    const state = SquadBrain.start();
    const back = SquadBrain.policy(plan, state)(battle, 1).units[hurt.id]?.move;
    expect(back, "it steps back").toBeDefined();
    expect(back!.x, "away from the wall, not to the far way out").toBeGreaterThan(18);
    expect(back!.x).toBeLessThan(24);
    state.retreating = "made up for the test";
    expect(SquadBrain.policy(plan, state)(battle, 1).units[hurt.id]?.move).toEqual(retreat);
  });

  it("told to shoot, breaks the wall from three tiles away with nobody at it, and a wrecker that came along waits at the entry", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 1, healers: 2, ranged: 3 }, { x: 8, y: 25 }), towers: [], ramparts: wallLine(30_000) };
    const far: WayIn = { wall: key(25, 25), stand: [{ x: 22, y: 24 }, { x: 22, y: 25 }, { x: 22, y: 26 }], support: [{ x: 21, y: 24 }, { x: 21, y: 25 }, { x: 21, y: 26 }] };
    const { outcome, state, battle: end } = SiegeSim.play(battle, { ways: [far], retreat, minHealers: 1, shoot: true }, SiegeSim.defender(), 400);
    expect(state.done).toBe(true);
    expect(state.retreating).toBeUndefined();
    expect(outcome.left[1]).toBe(6);
    // 30,000 at 3 fighters: far slower than a wrecker, and still done.
    expect(outcome.ticks).toBeGreaterThan(40);
    const ours = end.units.filter((u) => u.side === 1);
    for (const u of ours) expect(u.x, `${u.id} keeps two tiles off the wall`).toBeLessThanOrEqual(23);
    const wrecker = ours.find((u) => u.body.includes("work"))!;
    expect([wrecker.x, wrecker.y]).toEqual([retreat.x, retreat.y]);
  });

  it("told to shoot with no ranged fighter left, withdraws", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 0, healers: 2, ranged: 0 }, { x: 8, y: 25 }), towers: [], ramparts: wallLine(30_000) };
    const far: WayIn = { wall: key(25, 25), stand: [{ x: 22, y: 25 }], support: [{ x: 21, y: 25 }] };
    const { state } = SiegeSim.play(battle, { ways: [far], retreat, minHealers: 1, shoot: true }, SiegeSim.defender(), 50);
    expect(state.retreating).toBe("no ranged fighter left");
  });

  it("pulls a badly hurt front creep back to be healed and sends it forward again", () => {
    const arsenal = Arsenal.of(5600, 0);
    const units = SiegeSim.squad(arsenal, { wreckers: 3, healers: 4, ranged: 0 }, { x: 22, y: 25 });
    units[0].hits = Math.floor(units[0].body.length * 100 * 0.3);
    const { state, battle: end } = SiegeSim.play({ units, towers: [], ramparts: wallLine(400_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 300);
    expect(state.done).toBe(true);
    expect(end.units.find((u) => u.id === "wrecker0")!.hits).toBe(units[0].body.length * 100);
  });
});
