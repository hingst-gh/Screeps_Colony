import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";
import { Explain } from "../../src/kernel/Explain";
import { SquadPlan } from "../../src/combat/SquadPlan";

describe("squad() by hand", () => {
  it("takes HEAL parts of their own and the split order for guards and close fighters, and for no other kind", () => {
    const run = new EmpireRun("W1N1");
    Explain.install(run.kernel);
    const squad = (global as unknown as { squad: (room: string, set?: unknown) => string }).squad;
    const said = squad("W2N1", { fighter: [2, 6, 2, 1, "split"], healer: [1, 3, 0, 2, "split"] });
    expect(Memory.squads!.W2N1).toEqual({ defender: 2, medic: 1, forms: { defender: { sets: 6, tough: 2, heal: 1, order: "split" }, medic: { sets: 3, tough: 0 } } });
    expect(said).toContain("1 HEAL of its own");
    // The form as the guard process fits it to a 1,300 room: HEAL first, then the sets.
    const form = SquadPlan.fit("defender", Memory.squads!.W2N1.forms!.defender, 1300);
    expect(form).toMatchObject({ heal: 1, order: "split" });
    expect(SquadPlan.body("defender", form).slice(-1)).toEqual(["heal"]);
    expect(SquadPlan.price("defender", form)).toBeLessThanOrEqual(1300);
    squad("W2N1");
    expect(Memory.squads!.W2N1).toBeUndefined();
  });
});
