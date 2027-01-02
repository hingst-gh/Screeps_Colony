import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { WallPace } from "../../src/defense/WallPace";
import { Tuning } from "../../src/config/Tuning";

describe("the schedule a rampart line rises on", () => {
  it("gives a room that opens on a date four fifths of the time until then, and an open room a fixed span", () => {
    new Sim("W1N1");
    const day = 86400000;
    // Ten days at 4 s a tick are 216,000 ticks.
    expect(WallPace.due("respawn", 10 * day, 1000, 0, 4000)).toBe(1000 + 172800);
    expect(WallPace.due("normal", undefined, 1000, 0, 4000)).toBe(1000 + Tuning.WALL_PACE_OPEN_TICKS);
    // Too far off, unknown, or no date: no schedule.
    expect(WallPace.due("novice", 30 * day, 1000, 0, 4000)).toBeUndefined();
    expect(WallPace.due(undefined, undefined, 1000, 0, 4000)).toBeUndefined();
    expect(WallPace.due("respawn", null, 1000, 0, 4000)).toBeUndefined();
    // A day before: never shorter than the least span.
    expect(WallPace.due("respawn", 1000, 1000, 0, 4000)).toBe(1000 + Tuning.WALL_PACE_MIN_TICKS);
  });

  it("is behind when the line holds less than a straight line from its start to the goal", () => {
    const pace = { at: 1000, sum: 10_000_000, by: 101000 };
    expect(WallPace.expected(pace, 50_000_000, 1000)).toBe(10_000_000);
    expect(WallPace.expected(pace, 50_000_000, 51000)).toBe(30_000_000);
    expect(WallPace.expected(pace, 50_000_000, 200000)).toBe(50_000_000);
    expect(WallPace.behind(pace, 50_000_000, 29_000_000, 51000)).toBe(true);
    expect(WallPace.behind(pace, 50_000_000, 31_000_000, 51000)).toBe(false);
  });

  it("guesses a tick's length until it has measured one", () => {
    WallPace.reset();
    expect(WallPace.tickMs(100, 0)).toBe(Tuning.TICK_MS_GUESS);
    expect(WallPace.tickMs(300, 600000)).toBe(Tuning.TICK_MS_GUESS);
    expect(WallPace.tickMs(1100, 3000000)).toBe(3000);
    WallPace.reset();
  });

  it("keeps the last of the stock from the builders", () => {
    expect(WallPace.floor(20250)).toBe(10125);
    expect(WallPace.floor(undefined)).toBe(Tuning.SIEGE_STORAGE_FLOOR);
  });
});
