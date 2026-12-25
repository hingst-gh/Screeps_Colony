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
  // "shore": while pioneers are the only builders, they are also the only
  // ones who can keep a rampart they have just built from decaying away.
  private static readonly DUTIES: Duty[] = ["fill", "guard", "tower", "shore", "build", "upgrade"];
  // At controller level 1 nothing useful can be built: no extensions are
  // allowed yet, and level 2 costs only 200 energy. So upgrade first, and
  // leave any construction sites (such as ones a previous bot placed) for later.
  private static readonly LEVEL_ONE_DUTIES: Duty[] = ["fill", "upgrade"];
  private static readonly NO_SPAWN_DUTIES: Duty[] = ["guard", "build", "upgrade"];
  private static readonly NO_SPAWN_LEVEL_ONE_DUTIES: Duty[] = ["upgrade", "build"];

  run(): void {
    const pioneers = ColonyStore.byRole(this.roomName, "pioneer");
    // A pioneer of this colony standing in another room without a task
    // (made by a parent, or handed over) walks here at once, empty or
    // not. Work is only given out inside the room.
    // Not while this colony is being attacked and its creeps have
    // fallen back: they stay away until it has been quiet.
    const away = (Memory.expansion?.hold?.[this.roomName] ?? 0) > Game.time;
    for (const creep of pioneers) {
      if (away || creep.spawning || creep.memory.task || creep.pos.roomName === this.roomName) continue;
      creep.memory.task = { t: "travel", id: "", room: this.roomName, by: this.label, why: `going to its colony ${this.roomName}` };
    }
    const view = this.view;
    if (!view) return;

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
      // Energy lying around unclaimed means the room digs faster than it
      // spends: more hands, one per so much spare energy.
      const spare =
        view.dropped.reduce((sum, pile) => sum + pile.amount, 0) +
        view.tombstones.reduce((sum, tomb) => sum + tomb.store[RESOURCE_ENERGY], 0) +
        view.sourceContainers.reduce((sum, box) => sum + box.store[RESOURCE_ENERGY], 0);
      const extra = Math.floor(spare / Tuning.PIONEER_PER_SPARE_ENERGY);
      want = Math.min(Tuning.PIONEERS_MAX, Math.max(Tuning.PIONEERS_MIN, spots + 1) + extra);
      this.state.spare = spare;
      this.state.extra = extra;
      ColonyStore.request(this.roomName, {
        key: "pioneer",
        role: "pioneer",
        kind: "worker",
        want,
        priority: Tuning.SPAWN_PRIORITY_PIONEER,
        by: this.label,
        reason:
          `stage 1 runs on pioneers (${spots} free digging spots plus 1, at least ${Tuning.PIONEERS_MIN})` +
          (extra > 0 ? `, and ${extra} more because ${spare} energy is lying unused` : ""),
      });
    }

    const levelOne = (view.room.controller?.level ?? 0) < 2;
    // A room without a spawn (just claimed, or its spawn was lost) needs
    // one built before anything else.
    // A new room without a spawn: the first 200 energy goes to the
    // controller. Level 2 brings a safe mode, which protects the room
    // long before a 15,000-energy spawn could.
    const duties = view.spawns.length === 0 ? (levelOne ? PioneerProcess.NO_SPAWN_LEVEL_ONE_DUTIES : PioneerProcess.NO_SPAWN_DUTIES) : levelOne ? PioneerProcess.LEVEL_ONE_DUTIES : PioneerProcess.DUTIES;
    let assigned = 0;
    // In a new room at level 1 only as much goes to the controller as
    // level 2 still needs. Once that much is aboard creeps on their way
    // to upgrade, every other load goes to the spawn site. (Seen live:
    // all three settlers carried to the controller first.)
    const firstSpawn = view.spawns.length === 0 && levelOne;
    const controller = view.room.controller;
    const need = firstSpawn && controller ? Math.max(0, controller.progressTotal - controller.progress) : 0;
    let aboard = firstSpawn ? pioneers.filter((c) => c.memory.task?.t === "upgrade").reduce((sum, c) => sum + c.store[RESOURCE_ENERGY], 0) : 0;
    for (const creep of pioneers) {
      if (creep.pos.roomName !== this.roomName) continue;
      const enough = firstSpawn && aboard >= need;
      const list = enough ? PioneerProcess.NO_SPAWN_DUTIES : duties;
      if (WorkerDuties.assign(creep, view, list, { by: this.label, allowHarvest: true, topUp: true })) {
        assigned++;
        if (firstSpawn && creep.memory.task?.t === "upgrade") aboard += creep.store[RESOURCE_ENERGY];
      }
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
    if (this.stage === 1 && (this.state.extra as number) > 0) {
      lines.push(`${this.state.extra} of those are extra, because ${this.state.spare} energy is lying unused (one more per ${Tuning.PIONEER_PER_SPARE_ENERGY}).`);
    }
    if (this.state.levelOne) lines.push("The controller is still level 1, so for now they only fill the spawn and upgrade. Building starts at level 2, when extensions are allowed.");
    if ((this.state.idle as number) > 0) lines.push(`${this.state.idle} have nothing to do right now (no energy to fetch, or no work).`);
    return lines;
  }
}
