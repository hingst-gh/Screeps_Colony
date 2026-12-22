import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Duty, WorkerDuties } from "../../creeps/WorkerDuties";
import { ColonyChild } from "./ColonyChild";

// Pioneers are do-everything creeps: they dig energy, carry it to the
// spawn, build and upgrade. They are slow at each job but need nothing else
// to exist, which makes them how a colony starts and how it restarts after
// a disaster. From stage 2 on, miners and haulers replace them.
export class PioneerProcess extends ColonyChild {
  static readonly TYPE = "pioneers";
  private static readonly DUTIES: Duty[] = ["fill", "guard", "tower", "build", "upgrade"];
  // At controller level 1 nothing useful can be built: no extensions are
  // allowed yet, and level 2 costs only 200 energy. So upgrade first, and
  // leave any construction sites (such as ones a previous bot placed) for later.
  private static readonly LEVEL_ONE_DUTIES: Duty[] = ["fill", "upgrade"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const pioneers = ColonyStore.byRole(this.roomName, "pioneer");

    let want = 0;
    if (this.stage === 1) {
      // As many as can dig at once on the spots miners leave free, plus one
      // that is always walking. Never fewer than two: with miners on every
      // spot, pioneers are still what carries and builds.
      const miners = ColonyStore.byRole(this.roomName, "miner");
      const spots = view.sources.reduce((sum, source) => {
        const taken = miners.filter((c) => c.memory.src === source.id).length;
        return sum + Math.min(Math.max(0, view.spotsAt(source) - taken), Tuning.PIONEERS_PER_SOURCE_MAX);
      }, 0);
      want = Math.min(Tuning.PIONEERS_MAX, Math.max(Tuning.PIONEERS_MIN, spots + 1));
      ColonyStore.request(this.roomName, {
        key: "pioneer",
        role: "pioneer",
        kind: "worker",
        want,
        priority: Tuning.SPAWN_PRIORITY_PIONEER,
        by: this.label,
        reason: `stage 1 runs on pioneers (${spots} free digging spots plus 1, at least ${Tuning.PIONEERS_MIN})`,
      });
    }

    const levelOne = (view.room.controller?.level ?? 0) < 2;
    const duties = levelOne ? PioneerProcess.LEVEL_ONE_DUTIES : PioneerProcess.DUTIES;
    let assigned = 0;
    for (const creep of pioneers) {
      if (WorkerDuties.assign(creep, view, duties, { by: this.label, allowHarvest: true })) assigned++;
    }
    this.state.levelOne = levelOne;
    this.state.have = pioneers.length;
    this.state.want = want;
    this.state.idle = pioneers.filter((c) => !c.memory.task && !c.spawning).length;
    if (assigned > 0) this.state.lastAssigned = Game.time;
  }

  override status(): string {
    return `${this.state.have ?? 0} pioneers, want ${this.state.want ?? 0}`;
  }

  explain(): string[] {
    const lines = [`Has ${this.state.have ?? 0} pioneers and wants ${this.state.want ?? 0}.`];
    lines.push(
      this.stage === 1
        ? "Stage 1: pioneers do everything. Order of work: fill spawn and extensions, save the controller if it is about to downgrade, fill towers, build, upgrade."
        : "Stage 2 or later: no new pioneers are ordered. Any still alive keep working until they die of age. One is made in an emergency if no creep can carry energy.",
    );
    if (this.state.levelOne) lines.push("The controller is still level 1, so for now they only fill the spawn and upgrade. Building starts at level 2, when extensions are allowed.");
    if ((this.state.idle as number) > 0) lines.push(`${this.state.idle} have nothing to do right now (no energy to fetch, or no work).`);
    return lines;
  }
}
