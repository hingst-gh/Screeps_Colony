import { writeFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { Battle, BattleSim, Unit } from "../../src/combat/BattleSim";
import { DefencePlan, Raider } from "../../src/combat/DefencePlan";
import { Playbooks } from "../../src/combat/Playbooks";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { SiegePlan } from "../../src/defense/SiegePlan";
import { Arsenal, Tier } from "../../src/siege/Arsenal";
import { SiegeSim } from "../../src/siege/SiegeSim";
import { SquadPlan, WayIn } from "../../src/siege/SquadBrain";
import "../helpers/sim";

// One-off test before the zone walls drop: a level 8 neighbour attacks a
// room of ours at level 4, 5 or 6 with the siege code's own squads. The
// defence is what the bot would field: the towers and spawn energy of the
// level, the rampart goal, and the defenders DefencePlan.choose picks.
//
// The wall runs along x = 25, our room east of it, the squad comes from
// the west. Towers stand 6 tiles behind the wall.
const key = (x: number, y: number): number => x * 50 + y;
const way = (y: number): WayIn => ({
  wall: key(25, y),
  stand: [{ x: 24, y: y - 1 }, { x: 24, y }, { x: 24, y: y + 1 }],
  support: [{ x: 23, y: y - 1 }, { x: 23, y }, { x: 23, y: y + 1 }, { x: 23, y: y - 2 }, { x: 23, y: y + 2 }],
});
const retreat = { x: 2, y: 25 };
const TOWERS = [0, 0, 0, 1, 1, 2, 2, 3, 6];
const CAPACITY = [300, 300, 550, 800, 1300, 1800, 2300, 5600, 12900];

export interface Squad {
  name: string;
  count: { wreckers: number; healers: number; ranged: number };
}

export interface Result {
  breached: boolean;
  ticks: number;
  squad: number;
  squadLeft: number;
  squadLost: number; // energy value of the squad's creeps that died
  squadCost: number; // energy to make the squad
  minerals: number; // boost compounds used on it
  defenders: string;
  defendersLost: number;
  towerEnergy: number; // left in the towers at the end
  why: string;
}

function raider(u: Unit): Raider {
  const n = (kind: "work" | "ranged" | "heal" | "attack"): number => BattleSim.parts(u, kind);
  const tough = u.body.filter((p) => p === "tough").length;
  return { work: n("work"), attack: n("attack"), ranged: n("ranged"), heal: n("heal"), hits: u.hits, tough: u.tough ? tough * 100 : undefined, soak: u.tough };
}

export function assault(level: number, tier: Tier, squad: Squad, opts: { war?: boolean; garrison?: boolean; refill?: number; drain?: boolean; ticks?: number; towersAt?: number } = {}): Result {
  const arsenal = Arsenal.of(12900, tier);
  const hits = SiegePlan.rampartGoal(level, opts.war ?? true);
  const units = SiegeSim.squad(arsenal, squad.count, { x: 6, y: 25 });
  const towers: Battle["towers"] = [];
  for (let i = 0; i < TOWERS[level]; i++) towers.push({ side: 0, x: 25 + (opts.towersAt ?? 6), y: 25 + (i % 2 === 0 ? i : -i), energy: 1000, refill: opts.refill ?? 10 });
  const ramparts: Battle["ramparts"] = {};
  for (let y = 1; y <= 48; y++) ramparts[key(25, y)] = { side: 0, hits };
  // The defenders the bot would order against this force.
  const choice = DefencePlan.choose(units.map(raider), Tuning.DEFENDERS_MAX, CAPACITY[level], towers.map(() => (opts.towersAt ?? 6) + 1), hits, "siege");
  const defenders: Unit[] = [];
  if (opts.garrison ?? true) {
    const spots = [24, 26, 23, 27];
    for (let i = 0; i < choice.melee + choice.ranged; i++) {
      const body = DefencePlan.body(Bodies.build(i < choice.melee ? "defender" : "archer", CAPACITY[level]));
      defenders.push({ id: `d${i}`, side: 0, x: 25, y: spots[i % spots.length], body, hits: body.length * 100 });
    }
  }
  const battle: Battle = { units: [...units, ...defenders], towers, ramparts, rampartMax: hits };
  const plan: SquadPlan = opts.drain ? { ways: [], retreat, drain: [{ x: 11, y: 24 }, { x: 11, y: 26 }, { x: 11, y: 25 }] } : { ways: [way(25), way(40)], retreat, minHealers: Math.min(1, squad.count.healers) };
  const played = SiegeSim.play(battle, plan, SiegeSim.defender({ repair: () => key(25, 25) }), opts.ticks ?? 1500);
  const cost = (body: typeof arsenal.healer): number => Arsenal.cost(body);
  const boost = (body: typeof arsenal.healer): number => {
    const b = Arsenal.boostCost(body, tier);
    return b.tough + b.work + b.heal + b.ranged + b.move;
  };
  const c = squad.count;
  return {
    breached: played.state.done === true,
    ticks: played.outcome.ticks,
    squad: units.length,
    squadLeft: played.outcome.left[1],
    squadLost: played.outcome.lost[1],
    squadCost: c.wreckers * cost(arsenal.wrecker) + c.healers * cost(arsenal.healer) + c.ranged * cost(arsenal.ranged),
    minerals: c.wreckers * boost(arsenal.wrecker) + c.healers * boost(arsenal.healer) + c.ranged * boost(arsenal.ranged),
    defenders: (opts.garrison ?? true) ? `${choice.melee} close, ${choice.ranged} ranged` : "none yet",
    defendersLost: played.outcome.lost[0],
    towerEnergy: played.battle.towers.reduce((sum, t) => sum + (t.energy ?? 0), 0),
    why: played.state.done ? "wall broken" : played.state.retreating ?? (played.outcome.left[1] === 0 ? "squad killed" : "still at it when time ran out"),
  };
}

export const SQUADS: Squad[] = [
  { name: "pair (wrecker, healer)", count: { wreckers: 1, healers: 1, ranged: 0 } },
  { name: "four (2 wreckers, 2 healers)", count: { wreckers: 2, healers: 2, ranged: 0 } },
  { name: "seven (3 wreckers, 3 healers, 1 ranged)", count: { wreckers: 3, healers: 3, ranged: 1 } },
];

// A squad with no wall-breakers: the siege brain does not send one at a
// wall, so it is played with the plain "siege" habit of Playbooks
// (everyone shoots the weakest rampart, mass attack and all).
export function rangedAssault(level: number, tier: Tier, n: number, war = true): { breached: boolean; ticks: number; left: number; lost: number } {
  const arsenal = Arsenal.of(12900, tier);
  const hits = SiegePlan.rampartGoal(level, war);
  const units = SiegeSim.squad(arsenal, { wreckers: 0, healers: 0, ranged: n }, { x: 21, y: 25 });
  const towers: Battle["towers"] = [];
  for (let i = 0; i < TOWERS[level]; i++) towers.push({ side: 0, x: 31, y: 25 + (i % 2 === 0 ? i : -i), energy: 1000, refill: 10 });
  const ramparts: Battle["ramparts"] = {};
  for (let y = 1; y <= 48; y++) ramparts[key(25, y)] = { side: 0, hits };
  const out = BattleSim.run({ units, towers, ramparts, rampartMax: hits }, [SiegeSim.defender({ repair: () => key(25, 25) }), Playbooks.enemy("siege", 0.5)], 1500, true);
  return { breached: out.breached, ticks: out.ticks, left: out.left[1], lost: out.lost[1] };
}

// A raid on a room we only dig in: no towers, no walls. The raiders are
// the siege code's ranged creeps; ours are what GuardProcess can send
// from a room of this level (ranged against players, two at most).
export function raid(level: number, tier: Tier, raiders: number, guards: number): { winner: string; ticks: number; raidersLeft: number; raidLost: number; guardsLeft: number; guardLost: number; guardCost: number } {
  const arsenal = Arsenal.of(12900, tier);
  const units = SiegeSim.squad(arsenal, { wreckers: 0, healers: 0, ranged: raiders }, { x: 15, y: 25 });
  const body = DefencePlan.body(Bodies.build("archer", CAPACITY[level]));
  for (let i = 0; i < guards; i++) units.push({ id: `g${i}`, side: 0, x: 30, y: 24 + i, body, hits: body.length * 100 });
  const out = BattleSim.run({ units, towers: [], ramparts: {} }, [Playbooks.enemy("kite"), Playbooks.enemy("kite")], 300);
  return {
    winner: out.winner === 0 ? "guards" : out.winner === 1 ? "raiders" : "nobody",
    ticks: out.ticks,
    raidersLeft: out.left[1],
    raidLost: out.lost[1],
    guardsLeft: out.left[0],
    guardLost: out.lost[0],
    guardCost: guards * Bodies.cost(Bodies.build("archer", CAPACITY[level])),
  };
}

const OUT = process.env.ASSAULT_OUT;

describe("attacks on a young room of ours", () => {
  // Three results of the table, kept as tests: if a change to the
  // defence or the siege code moves one of them, the report in
  // docs/guide/attack-test-levels-4-6.md is out of date.
  // Changed by siege change 88: the squad's wreckers now wait for a
  // healer beside them, so the squad no longer walks apart under the
  // tower and withdraws on the approach.
  it("an unboosted squad of seven breaks the peace walls of a level 4 room caught by surprise, and is turned away by war walls", () => {
    const r = assault(4, 0, SQUADS[2], { war: false, garrison: false });
    expect(r.breached).toBe(true);
    expect(r.squadLeft).toBe(7);
    const war = assault(4, 0, SQUADS[2]);
    expect(war.breached).toBe(false);
    expect(war.why).toMatch(/healing has been below/);
    expect(war.squadLeft).toBe(7);
  });

  it("a fully boosted pair breaks a level 4 wall at war strength in under 100 ticks and loses nothing", () => {
    const r = assault(4, 3, SQUADS[0]);
    expect(r.breached).toBe(true);
    expect(r.ticks).toBeLessThan(100);
    expect(r.squadLost).toBe(0);
    expect(r.defenders).toBe("0 close, 0 ranged");
  });

  it("one unboosted ranged raider beats two of our ranged guards in a remote room", () => {
    const r = raid(5, 0, 1, 2);
    expect(r.winner).toBe("raiders");
    expect(r.raidLost).toBe(0);
  });

  it.skipIf(!OUT)("plays the table", () => {
    const lines: string[] = [];
    const cell = (r: Result): string => (r.breached ? `BROKEN in ${r.ticks} (${r.defenders})` : `held: left after ${r.ticks} (${r.defenders})`) + (r.squadLeft < r.squad ? `, ${r.squad - r.squadLeft} of ${r.squad} killed` : "");
    for (const level of [4, 5, 6]) {
      lines.push(`\n## Level ${level}: ${TOWERS[level]} tower(s), spawn energy ${CAPACITY[level]}, ramparts ${SiegePlan.rampartGoal(level, false)} in peace, ${SiegePlan.rampartGoal(level, true)} at war`);
      lines.push("| attack | cost: energy + compounds | war walls, towers 6 off | war walls, towers 12 off | war walls, towers 20 off | peace walls, no defenders yet, towers 6 off |");
      lines.push("|---|---|---|---|---|---|");
      for (const tier of [0, 1, 2, 3] as Tier[]) {
        for (const squad of SQUADS) {
          const a = assault(level, tier, squad);
          lines.push(`| T${tier} ${squad.name} | ${a.squadCost} + ${a.minerals} | ${cell(a)} | ${cell(assault(level, tier, squad, { towersAt: 12 }))} | ${cell(assault(level, tier, squad, { towersAt: 20 }))} | ${cell(assault(level, tier, squad, { war: false, garrison: false }))} |`);
        }
        const r = rangedAssault(level, tier, 4);
        const p = rangedAssault(level, tier, 4, false);
        lines.push(`| T${tier} four ranged (plain siege habit) | | ${r.breached ? `BROKEN in ${r.ticks}` : `held ${r.ticks} ticks`}, ${4 - r.left} of 4 killed | | | ${p.breached ? `BROKEN in ${p.ticks}` : `held ${p.ticks} ticks`}, ${4 - p.left} of 4 killed |`);
      }
      lines.push("");
      lines.push("Raid on a remote room (no towers): raiders against our ranged guards, both keeping their distance");
      for (const tier of [0, 3] as Tier[]) {
        for (const [raiders, guards] of [[1, 1], [1, 2], [2, 2]]) {
          const r = raid(level, tier, raiders, guards);
          lines.push(`- T${tier}, ${raiders} raider(s) against ${guards} guard(s): ${r.winner} win after ${r.ticks} ticks; raiders left ${r.raidersLeft}, lost ${r.raidLost} energy of creeps; guards left ${r.guardsLeft}, lost ${r.guardLost} of ${r.guardCost}`);
        }
      }
    }
    writeFileSync(OUT!, lines.join("\n") + "\n");
    expect(lines.length).toBeGreaterThan(10);
  }, 900000);
});
