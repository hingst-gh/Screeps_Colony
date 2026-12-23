import { describe, expect, it } from "vitest";
import "../helpers/sim";
import { Sim } from "../helpers/sim";
import { Bodies } from "../../src/creeps/Bodies";
import { RemotePlan } from "../../src/outposts/RemotePlan";
import { ReservePlan } from "../../src/outposts/ReservePlan";

new Sim("W1N1");
const setup = { boxed: true, container: true };
const hauler = Bodies.build("hauler", 1300);
const pair = (distance: number) => ({
  plain: RemotePlan.estimate(distance, 1500, Bodies.build("remoteMiner", 1300), hauler, setup),
  reserved: RemotePlan.estimate(distance, 3000, Bodies.build("reservedMiner", 1300), hauler, setup),
});

describe("whether to reserve a room", () => {
  it("needs two CLAIM parts: one only keeps pace with the countdown", () => {
    const one = ReservePlan.verdict([pair(50)], Bodies.build("reserver", 800), 60);
    expect(one.ok).toBe(false);
    expect(one.why).toContain("less reservation than runs down");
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
});
