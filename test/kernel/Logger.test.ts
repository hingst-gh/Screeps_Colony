import { beforeEach, describe, expect, it } from "vitest";
import { Logger } from "../../src/kernel/Logger";
import { mockGame, MockGame } from "../helpers/mockGame";

describe("Logger", () => {
  let game: MockGame;
  beforeEach(() => (game = mockGame()));

  it("hides messages below the default level", () => {
    Logger.debug("Spawn", "quiet");
    Logger.info("Spawn", "loud");
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toContain("loud");
  });

  it("lets one tag show more detail than the default", () => {
    Logger.setLevel("debug", "Hauling");
    Logger.debug("Hauling W24S27", "detail");
    Logger.debug("Spawn", "still quiet");
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toContain("detail");
  });

  it("keeps levels in Memory so they survive a reset", () => {
    Logger.setLevel("error");
    expect(Memory.log?.level).toBe("error");
    Logger.warn("Spawn", "hidden");
    expect(game.logs).toHaveLength(0);
  });

  it("notifies the owner and logs it", () => {
    Logger.notify("Colony lost");
    expect(game.notifications).toEqual(["Colony lost"]);
    expect(game.logs[0]).toContain("Colony lost");
  });
});
