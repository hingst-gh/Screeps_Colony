import { beforeEach, describe, expect, it } from "vitest";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { mockGame, MockGame } from "../helpers/mockGame";

function advance(kernel: Kernel, game: MockGame, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    game.nextTick();
  }
}

describe("EmpireProcess and ColonyProcess", () => {
  let game: MockGame;
  let kernel: Kernel;
  beforeEach(() => {
    game = mockGame();
    kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  });

  it("starts one colony per owned room and ignores rooms it does not own", () => {
    game.setRooms([
      { name: "W24S27", my: true, level: 2, energyAvailable: 250, energyCapacityAvailable: 300 },
      { name: "W23S27", my: false },
    ]);
    advance(kernel, game, 2);
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Empire", "Colony W24S27"]);
    const tree = Explain.tree(kernel);
    expect(tree).toContain("Empire   sleeping");
    expect(tree).toContain("1 colony");
    expect(tree).toContain("└─ Colony W24S27   cpu 0.0   controller level 2, energy 250/300");
  });

  it("does not create a second colony for the same room on later checks", () => {
    game.setRooms([{ name: "W24S27", my: true }]);
    advance(kernel, game, 25);
    expect(kernel.table.all()).toHaveLength(2);
  });

  it("starts a colony when a room is gained and stops it when the room is lost", () => {
    game.setRooms([{ name: "W24S27", my: true }]);
    advance(kernel, game, 2);
    game.setRooms([{ name: "W24S27", my: true }, { name: "W25S27", my: true }]);
    advance(kernel, game, 11);
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Empire", "Colony W24S27", "Colony W25S27"]);
    game.setRooms([{ name: "W25S27", my: true }]);
    advance(kernel, game, 11);
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Empire", "Colony W25S27"]);
    expect(Explain.explain(kernel, "Empire")).toContain("Stopped Colony W24S27 because the room is no longer ours");
  });

  it("a colony runs with no empire process at all", () => {
    game.setRooms([{ name: "W24S27", my: true, level: 3 }]);
    const alone = new Kernel(registerAll(new ProcessRegistry()), "colony", "Colony W24S27");
    alone.tick();
    alone.table.root()!.state.room = "W24S27";
    game.nextTick();
    alone.tick();
    expect(alone.lastTick.crashed).toBe(0);
    expect(Explain.explain(alone, "Colony W24S27")).toContain("Controller level 3");
  });

  it("a colony whose room is not visible waits instead of crashing", () => {
    game.setRooms([{ name: "W24S27", my: true }]);
    advance(kernel, game, 2);
    game.setRooms([]);
    kernel.tick();
    expect(kernel.lastTick.crashed).toBe(0);
    expect(Explain.tree(kernel)).toContain("room not visible");
  });
});
