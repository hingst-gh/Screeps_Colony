import { KeeperPlan } from "../../src/keepers/KeeperPlan";
import { Sim, SimCreep, SimPos, SimStructure } from "./sim";

export const KEEPER_BODY = [...Array(17).fill("tough"), ...Array(13).fill("move"), ...Array(10).fill(["attack", "ranged_attack"]).flat()] as string[];

// The game's keepers, played by the engine's rules: a lair starts its
// count when its keeper is first hurt or missing, and 300 ticks later a
// fresh one stands on the lair. A keeper walks to its source, strikes
// the weakest creep beside it and shoots the weakest within 3 tiles.
export class Keepers {
  timers = new Map<string, number>();
  shotAt = new Map<string, number>(); // creep name -> times a keeper hurt it
  constructor(private sim: Sim, private lairs: Array<{ lair: SimStructure; source: SimPos }>, private room: string) {}
  step(): void {
    const sim = this.sim;
    for (const { lair, source } of this.lairs) {
      const name = `Keeper${lair.id}`;
      let keeper = sim.creeps.find((c) => c.name === name && c.hits > 0);
      if (!this.timers.has(lair.id) && (!keeper || keeper.hits < 5000)) this.timers.set(lair.id, sim.time + 300);
      const due = this.timers.get(lair.id);
      if (due !== undefined && sim.time >= due - 1) {
        sim.creeps = sim.creeps.filter((c) => c.name !== name);
        keeper = sim.addCreep(name, KEEPER_BODY, lair.pos.x, lair.pos.y, "Source Keeper", this.room);
        this.timers.delete(lair.id);
      }
      const left = this.timers.get(lair.id);
      lair.ticksToSpawn = left === undefined ? undefined : left - sim.time;
      if (!keeper) continue;
      if (keeper.pos.getRangeTo(source) > 1) {
        keeper.pos = new SimPos(keeper.pos.x + Math.sign(source.x - keeper.pos.x), keeper.pos.y + Math.sign(source.y - keeper.pos.y), this.room);
      }
      const near = (range: number): SimCreep | undefined =>
        sim.creeps.filter((c) => c.my && !c.spawning && c.pos.roomName === this.room && c.pos.getRangeTo(keeper!) <= range).sort((a, b) => a.hits - b.hits)[0];
      const hit = (target: SimCreep | undefined, damage: number): void => {
        if (!target) return;
        target.hits -= damage;
        this.shotAt.set(target.name, (this.shotAt.get(target.name) ?? 0) + 1);
      };
      // Its weapons are its last parts and die as it loses hits.
      const arms = KeeperPlan.keeperArms(keeper.hits);
      hit(near(1), arms.attack * 30);
      hit(near(3), arms.ranged * 10);
    }
  }
}

