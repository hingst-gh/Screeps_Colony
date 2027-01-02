import { describe, expect, it } from "vitest";
import "../helpers/sim";
import { Sim } from "../helpers/sim";
import { Bodies } from "../../src/creeps/Bodies";
import { RemotePlan } from "../../src/outposts/RemotePlan";
import { ReservePlan } from "../../src/outposts/ReservePlan";
import { Tuning } from "../../src/config/Tuning";

new Sim("W1N1");
const setup = { boxed: true, container: true };
const hauler = Bodies.build("hauler", 1300);
const pair = (distance: number) => ({
  plain: RemotePlan.estimate(distance, 1500, Bodies.build("remoteMiner", 1300), hauler, setup),
  reserved: RemotePlan.estimate(distance, 3000, Bodies.build("reservedMiner", 1300), hauler, setup),
});

describe("whether to reserve a room", () => {
  it("with one CLAIM part a reserver has to stand there, which pays only where the walk is short", () => {
    // One CLAIM part only keeps pace with the countdown: the room stays
    // reserved while the creep stands at the controller.
    const one = Bodies.build("reserver", 800);
    const near = ReservePlan.verdict([pair(30)], one, 35);
    expect(near.stand).toBe(true);
    expect(near.ok).toBe(true);
    // The same room costs more to hold this way than with two parts.
    const two = ReservePlan.verdict([pair(30)], Bodies.build("reserver", 1300), 35);
    expect(two.stand).toBeUndefined();
    expect(two.ratio).toBeGreaterThan(near.ratio);
    // Too far to arrive with any life left.
    const far = ReservePlan.verdict([pair(300)], one, 700);
    expect(far.ok).toBe(false);
    expect(far.why).toContain("too far");
    expect(ReservePlan.verdict([pair(50)], [], 60).ok).toBe(false);
  });

  it("pays for a room with a source at ordinary distance", () => {
    const reserver = Bodies.build("reserver", 1300);
    expect(reserver.filter((p) => p === "claim").length).toBe(2);
    const verdict = ReservePlan.verdict([pair(50)], reserver, 60);
    expect(verdict.ok).toBe(true);
    expect(verdict.cycle).toBe(2 * (600 - 60));
    // Two sources share one reserver, so the return is better still.
    expect(ReservePlan.verdict([pair(50), pair(50)], reserver, 60).ratio).toBeGreaterThan(verdict.ratio);
  });

  it("orders the next reserver only when the reservation runs low", () => {
    expect(ReservePlan.renew(0, 80)).toBe(true);
    expect(ReservePlan.renew(380, 80)).toBe(true);
    expect(ReservePlan.renew(900, 80)).toBe(false);
  });

  it("asks a lower return while the spawn has time to spare, and a little less to keep a reserved room", () => {
    // A busy spawn no longer raises the bar: the sums run low against what was measured.
    expect(ReservePlan.need(0.05, false)).toBe(Tuning.RESERVE_MIN_RETURN_IDLE);
    expect(ReservePlan.need(0.25, false)).toBe(Tuning.RESERVE_MIN_RETURN_IDLE);
    // A reserved room keeps the lower bar while the spawn is not
    // overbooked: its own reserver and larger crew use up the spare
    // time the decision was made with. (Seen: decided at 1.3, dropped
    // as "under the 1.5 needed", decided again.)
    expect(ReservePlan.need(0.05, true)).toBeCloseTo(Tuning.RESERVE_MIN_RETURN_IDLE * Tuning.RESERVE_KEEP_FACTOR);
    expect(1.3).toBeGreaterThanOrEqual(ReservePlan.need(0.05, true));
    // Nor does a busy spawn end it: the measured return reserved was
    // 1.9 where the sum said 1.3.
    expect(ReservePlan.need(-0.05, true)).toBeCloseTo(Tuning.RESERVE_MIN_RETURN_IDLE * Tuning.RESERVE_KEEP_FACTOR);
    expect(ReservePlan.need(0.25, true)).toBeGreaterThan(1);
  });

  it("lets a decision to reserve stand for a reserver's life", () => {
    expect(ReservePlan.held(undefined, 5000)).toBe(false);
    expect(ReservePlan.held(5000, 5000 + Tuning.RESERVE_DECISION_HOLD_TICKS - 1)).toBe(true);
    expect(ReservePlan.held(5000, 5000 + Tuning.RESERVE_DECISION_HOLD_TICKS)).toBe(false);
  });
});
