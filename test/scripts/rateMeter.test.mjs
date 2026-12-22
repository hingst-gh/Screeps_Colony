import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { RateMeter } from "../../scripts/rateMeter.mjs";

const NOW = 1_800_000_000_000;
let file;
let meter;
const answer = (limit, remaining, resetInSeconds) => (name) =>
  ({ "x-ratelimit-limit": limit, "x-ratelimit-remaining": remaining, "x-ratelimit-reset": NOW / 1000 + resetInSeconds })[name];

beforeEach(() => {
  file = join(mkdtempSync(join(tmpdir(), "meter-")), "limits.json");
  meter = new RateMeter(file, () => NOW);
});

describe("RateMeter", () => {
  it("allows calls while nothing is known", () => {
    expect(meter.check("GET", "user/memory")).toEqual({ wait: 0 });
  });

  it("keeps the last quarter for essential calls", () => {
    meter.record("GET", "user/code", 200, answer(60, 15, 1800));
    expect(meter.check("GET", "user/code").refuse).toMatch(/15 of 60 left.*30 min/);
    expect(meter.check("GET", "user/code", true)).toEqual({ wait: 0 });
    meter.record("GET", "user/code", 200, answer(60, 16, 1800));
    expect(meter.check("GET", "user/code")).toEqual({ wait: 0 });
  });

  it("refuses even essential calls when nothing is left", () => {
    meter.record("POST", "user/code", 200, answer(240, 0, 7200));
    expect(meter.check("POST", "user/code", true).refuse).toMatch(/none left/);
  });

  it("waits for a limit that renews within a minute", () => {
    meter.record("GET", "auth/me", 200, answer(120, 10, 20));
    expect(meter.check("GET", "user/branches")).toEqual({ wait: 20_000 });
  });

  it("forgets a limit once it has renewed", () => {
    meter.record("GET", "user/code", 200, answer(60, 0, -1));
    expect(meter.check("GET", "user/code")).toEqual({ wait: 0 });
  });

  it("does not let one exhausted limit block other calls", () => {
    meter.record("GET", "user/memory", 200, answer(1440, 0, 7200));
    expect(meter.check("GET", "user/code")).toEqual({ wait: 0 });
  });

  it("counts calls with their own limit towards the global one", () => {
    meter.record("GET", "auth/me", 200, answer(120, 31, 20));
    expect(meter.check("GET", "auth/me").wait).toBe(0);
    meter.record("GET", "user/memory", 200, answer(1440, 1000, 7200));
    expect(meter.check("GET", "auth/me").wait).toBe(20_000);
  });

  it("treats a 429 as nothing left, without needing headers", () => {
    meter.record("POST", "user/console", 429, () => null);
    expect(meter.check("POST", "user/console", true)).toEqual({ wait: 60_000 });
  });

  it("shares what it learned with the next run", () => {
    meter.record("GET", "user/code", 200, answer(60, 3, 1800));
    expect(new RateMeter(file, () => NOW).check("GET", "user/code").refuse).toBeDefined();
  });
});
