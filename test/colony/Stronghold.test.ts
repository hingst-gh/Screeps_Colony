import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { StrongholdRules } from "../../src/strongholds/StrongholdRules";
import { Sim, SimStructure } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}

const HOME = "W21S27";
const FORT = "W20S27";

// A level 1 stronghold played by the game's rules: while its core
// stands, its tower fires every tick at our creep nearest the core, 600
// up to 5 tiles and less beyond, 10 energy a shot; down to two shots it
// is refilled with one chance in a hundred each tick (here: after 100
// ticks). Damage to the core's tile lands on its rampart first, which
// the bot does by aiming at the rampart.
class Fort {
  core: SimStructure;
  tower: SimStructure;
  ramparts: SimStructure[];
  box: SimStructure;
  shots = 0;
  dry = 0;
  constructor(private sim: Sim, x: number, y: number) {
    this.core = sim.addStructure("invaderCore", x, y, 0, FORT);
    this.core.level = 1;
    this.tower = sim.addStructure("tower", x + 1, y + 1, 1000, FORT);
    this.box = sim.addStructure("container", x + 1, y, 0, FORT);
    this.box.store!.energy = 500; // stands in for its loot
    this.ramparts = [[0, 0], [1, 1], [0, 1], [1, 0]].map(([dx, dy]) => {
      const r = sim.addStructure("rampart", x + dx, y + dy, 0, FORT);
      r.hits = 100000;
      r.hitsMax = 300000000;
      return r;
    });
  }
  get alive(): boolean {
    return this.sim.structures.includes(this.core);
  }
  step(): void {
    if (!this.alive) return;
    const energy = this.tower.store!.energy;
    if (energy <= 20 && ++this.dry >= 100) {
      this.tower.store!.energy = 1000;
      this.dry = 0;
    }
    if (energy < 10) return;
    const range = (c: { pos: { x: number; y: number } }, to: SimStructure): number => Math.max(Math.abs(c.pos.x - to.pos.x), Math.abs(c.pos.y - to.pos.y));
    const target = this.sim.creeps.filter((c) => c.my && !c.spawning && c.pos.roomName === FORT).sort((a, b) => range(a, this.core) - range(b, this.core))[0];
    if (!target) return;
    target.hits -= StrongholdRules.towerDamage(range(target, this.tower));
    this.tower.store!.energy -= 10;
    this.shots++;
  }
}

describe("an Invader stronghold next door", () => {
  it("is left alone by a young colony, which says why", () => {
    const sim = new Sim(HOME);
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addRoom(FORT);
    const kernel = newKernel();
    for (let i = 0; i < 90; i++) {
      if (i === 5) (Memory.intel ??= {})[FORT] = { at: sim.time, sources: [], lairs: 0, core: true, coreLvl: 1, coreAt: { x: 25, y: 25 }, coreUntil: sim.time + 70000, others: [] };
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      sim.step();
    }
    const text = Explain.explain(kernel, `Strongholds ${HOME}`);
    expect(text).toContain("stronghold of level 1");
    expect(text).toContain("from controller level 6");
    expect(Memory.colonies![HOME].fort).toBeUndefined();
    expect(sim.creeps.some((c) => c.memory.role === "fort")).toBe(false);
  });

  it("at level 8 is attacked when it stands in a room the colony works: the squad stands the tower, breaks the core and opens the container", () => {
    const sim = new Sim(HOME);
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    sim.addRoom(FORT);
    const kernel = newKernel();
    const fort = new Fort(sim, 25, 25);
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
        fort.step();
        sim.step();
      }
    };
    run(300);
    sim.controller.level = 8;
    const hub = Memory.colonies![HOME].hub!;
    sim.addStructure("storage", hub.sx, hub.sy, 600000);
    sim.addStructure("spawn", 24, 32, 300);
    sim.addStructure("spawn", 28, 32, 300);
    // Spawn energy for the full bodies: 60 extensions of 200.
    for (let i = 0; i < 60; i++) sim.addStructure("extension", 2 + (i % 10), 2 + Math.floor(i / 10), 0);
    for (const s of sim.energyHolders()) if (s.structureType === "extension") s.enlarge(200);
    Memory.intel ??= {};
    Memory.intel[FORT] = { at: sim.time, sources: [], lairs: 0, core: true, coreLvl: 1, coreAt: { x: 25, y: 25 }, coreUntil: sim.time + 60000, others: [] };
    // Its loot alone does not pay for a squad.
    run(60);
    const before = Explain.explain(kernel, `Strongholds ${HOME}`);
    expect(before).toContain("Leave it alone");
    expect(Memory.colonies![HOME].fort).toBeUndefined();
    // The colony worked that room before the stronghold came: 20 energy a tick.
    const record = kernel.table.findByLabel(`Strongholds ${HOME}`)!;
    record.state.income = { [FORT]: { e: 20, at: sim.time } };
    const squad = () => sim.creeps.filter((c) => c.memory.role === "fort");
    for (let i = 0; i < 60 && !Memory.colonies![HOME].fort; i++) run(25);
    const job = () => Memory.colonies![HOME].fort!;
    expect(job(), Explain.explain(kernel, `Strongholds ${HOME}`)).toBeDefined();
    expect(job().shooters).toBe(1);
    expect(job().healers).toBe(3);
    // Made, met, and in.
    for (let i = 0; i < 80 && job().phase !== "fight"; i++) run(25);
    expect(job().phase, Explain.explain(kernel, `Strongholds ${HOME}`) + Explain.explain(kernel, `Spawn ${HOME}`)).toBe("fight");
    expect(squad().length).toBe(4);
    let lowest = 1;
    for (let i = 0; i < 1400 && job().phase === "fight"; i++) {
      run(1);
      for (const c of squad()) lowest = Math.min(lowest, c.hits / c.hitsMax);
    }
    // Nobody lost, nobody near death, the core gone.
    expect(job().phase, `${job().why} ${JSON.stringify(job())} core ${fort.core.hits} rampart ${fort.ramparts[0].hits} shots ${fort.shots}`).toBe("loot");
    expect(fort.alive).toBe(false);
    expect(fort.shots).toBeGreaterThan(100);
    expect(lowest).toBeGreaterThan(0.5);
    expect(job().retreats).toBe(0);
    // The shooter stood three tiles from the core, the healers four.
    expect(job().form!.s.every(([x, y]) => Math.max(Math.abs(x - 25), Math.abs(y - 25)) === 3)).toBe(true);
    expect(job().form!.h.every(([x, y]) => Math.max(Math.abs(x - 25), Math.abs(y - 25)) === 4)).toBe(true);
    // Then the container's rampart, and a carrier for what is inside.
    for (let i = 0; i < 80 && sim.structures.includes(fort.ramparts[3]); i++) run(25);
    expect(sim.structures.includes(fort.ramparts[3]), Explain.explain(kernel, `Strongholds ${HOME}`)).toBe(false);
    for (let i = 0; i < 80 && job().phase !== "over"; i++) run(25);
    expect(job().phase).toBe("over");
    expect(job().why).toContain("loot is home");
    expect(fort.box.store!.energy).toBe(0);
    // Its creeps are taken apart at home afterwards.
    run(300);
    expect(squad().length).toBe(0);
  });
});
