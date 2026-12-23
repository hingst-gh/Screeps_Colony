import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { PixelFacts, Pixels } from "../../src/kernel/Pixels";

const facts = (over: Partial<PixelFacts> = {}): PixelFacts => ({
  bucket: 10000,
  limit: 60,
  average: 8,
  peak: 20,
  sinceReset: 500,
  skipped: 0,
  crashed: 0,
  threat: 0,
  ...over,
});

describe("making a pixel from spare CPU", () => {
  it("is done with a full bucket, a quiet empire and CPU use far under the limit", () => {
    expect(Pixels.refusal(facts())).toBeUndefined();
  });
  it.each<[Partial<PixelFacts>, string]>([
    [{ bucket: 9999 }, "bucket"],
    [{ sinceReset: Tuning.PIXEL_SETTLE_TICKS - 1 }, "code was loaded"],
    [{ threat: 1 }, "under threat"],
    [{ skipped: 1 }, "skipped or crashed"],
    [{ crashed: 1 }, "skipped or crashed"],
    [{ average: 60 * Tuning.PIXEL_MAX_AVERAGE + 1 }, "per tick"],
    [{ peak: 60 * Tuning.PIXEL_MAX_PEAK + 1 }, "recent tick"],
  ])("is not done when %j", (over, why) => {
    expect(Pixels.refusal(facts(over))).toContain(why);
  });
});
