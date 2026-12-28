import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { SquadPlan, type SquadBoosts } from "../../src/combat/SquadPlan";
import { Raider } from "../../src/combat/DefencePlan";
import { Bodies } from "../../src/creeps/Bodies";
import { Playbooks } from "../../src/combat/Playbooks";

new Sim("W1N1");

// The group seen live in a remote room: four healers of 5 HEAL (one
// boosted to double), one creep with 1 ATTACK, one with 1 RANGED_ATTACK.
const healers: Raider[] = [
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 10, hits: 1000 },
  { attack: 1, ranged: 0, work: 0, heal: 0, hits: 455 },
  { attack: 0, ranged: 1, work: 0, heal: 0, hits: 455 },
];
// Two close fighters, a ranged one and a healer.
const brawl: Raider[] = [
  { attack: 8, ranged: 0, work: 0, heal: 0, hits: 1600 },
  { attack: 8, ranged: 0, work: 0, heal: 0, hits: 1600 },
  { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
  { attack: 0, ranged: 0, work: 0, heal: 6, hits: 1200 },
];

const small: Raider[] = [{ attack: 0, ranged: 2, work: 0, heal: 0, hits: 400 }];

describe("the cheapest squad that wins", () => {
  it("beats the healer group for no more than four full guards cost, with damage well above their healing", () => {
    for (const capacity of [800, 1300, 2300]) {
      const c = SquadPlan.choose(healers, capacity);
      expect(c.wins).toBe(true);
      // 2,360 before close fighters alone stopped counting against the
      // group's shooter (it can back off from one whose MOVE is going).
      expect(c.cost).toBeLessThanOrEqual(2850);
      // 25 HEAL beside one target mend 300 a tick.
      expect(SquadPlan.damage(c.mix, c.forms)).toBeGreaterThan(300 * 1.3);
      // What it settled on wins against the group as seen.
      expect(SquadPlan.play(healers, c.mix, c.forms, "chase").wins).toBe(true);
      expect(c.cost).toBe(SquadPlan.cost(c.mix, c.forms));
    }
  });

  it("never sends damage that cannot get through their healing", () => {
    expect(SquadPlan.choose(healers, 800, 1).wins).toBe(false);
  });

  it("cuts bodies down: a large room does not send its largest guard against one small Invader", () => {
    const c = SquadPlan.choose(small, 5600);
    expect(c.wins).toBe(true);
    expect(c.size).toBe(1);
    // The Invader only shoots, so it keeps away from a close fighter:
    // a small ranged guard is sent. A full guard there costs 3,540.
    expect(c.cost).toBeLessThan(1000);
    expect(c.mix.archer).toBe(1);
    expect(c.text).toContain("at full size");
    expect(SquadPlan.play(small, c.mix, c.forms, "chase").wins).toBe(true);
    expect(SquadPlan.play(small, c.mix, c.forms, "dodge").wins).toBe(true);
  });

  // Seen live in W25S21, ticks 75831812 to 75831878: one guard (5 TOUGH,
  // 14 MOVE, 6 ATTACK, 2 RANGED_ATTACK, 1 HEAL) killed the first Invader
  // and then chased the second, which only shoots, until it died.
  const kiter: Raider[] = [
    { attack: 1, ranged: 1, work: 1, heal: 0, hits: 1000, tough: 200, soak: 0.7 },
    { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1000, tough: 200, soak: 0.7 },
  ];

  it("does not send a lone close fighter after an Invader that shoots and keeps its distance", () => {
    const lone = { guard: 1, defender: 0, archer: 0, medic: 0 };
    const full = SquadPlan.choose(kiter, 1800, 1, "chase", ["guard"]);
    expect(SquadPlan.play(kiter, lone, full.forms, "dodge").wins).toBe(false);
    const c = SquadPlan.choose(kiter, 1800);
    expect(c.wins).toBe(true);
    expect(c.mix.archer + c.mix.medic).toBeGreaterThan(0);
    expect(SquadPlan.play(kiter, c.mix, c.forms, "dodge").wins).toBe(true);
  });

  it("keeps to the kinds it is held to", () => {
    const c = SquadPlan.choose(brawl.map((r) => ({ ...r, attack: 0 })), 800, 6, "chase", ["archer", "medic"]);
    expect(c.wins).toBe(true);
    expect(c.mix.guard + c.mix.defender).toBe(0);
    expect(c.mix.archer).toBeGreaterThan(0);
  });

  it("says so when nothing the room can make wins", () => {
    const army: Raider[] = Array.from({ length: 8 }, () => ({ attack: 0, ranged: 20, work: 0, heal: 10, hits: 5000 }));
    const c = SquadPlan.choose(army, 1300);
    expect(c.wins).toBe(false);
    expect(c.text).toContain("no mix of up to 6");
  });

  it("stays within its budget of model fights", () => {
    for (const capacity of [550, 1300, 5600]) {
      for (const group of [healers, brawl, small]) expect(SquadPlan.choose(group, capacity).tried).toBeLessThanOrEqual(40 + 30 + 16 + 4 + 15);
    }
  });
});

describe("squad bodies", () => {
  it("puts TOUGH in front, then MOVE, then the weapons", () => {
    const body = SquadPlan.body("guard", { sets: 3, tough: 4 });
    expect(body.slice(0, 4)).toEqual(["tough", "tough", "tough", "tough"]);
    expect(body.filter((p) => p === "attack").length).toBe(9);
    expect(body.filter((p) => p === "ranged_attack").length).toBe(3);
    expect(body.filter((p) => p === "move").length).toBe(16);
    expect(body.slice(4, 20).every((p) => p === "move")).toBe(true);
    expect(body[body.length - 1]).toBe("ranged_attack");
    expect(SquadPlan.price("guard", { sets: 3, tough: 4 })).toBe(3 * 590 + 4 * 60);
  });

  it("cuts a form to what the room can make and a creep can carry", () => {
    expect(SquadPlan.fit("guard", { sets: 50, tough: 24 }, 1300)).toEqual({ sets: 2, tough: 2 });
    expect(SquadPlan.fit("guard", { sets: 50, tough: 24 }, 5600)).toEqual({ sets: 6, tough: 1 });
    expect(SquadPlan.fit("medic", { sets: 2, tough: 0 }, 5600)).toEqual({ sets: 2, tough: 0 });
  });

  it("plays a squad set by hand and names its bodies", () => {
    const forms = { ...SquadPlan.full(2300), guard: { sets: 3, tough: 4 } };
    const c = SquadPlan.given(healers, SquadPlan.mix({ guard: 2, medic: 1 }), forms, "chase", SquadPlan.full(2300));
    expect(c.size).toBe(3);
    expect(c.cost).toBe(2 * (3 * 590 + 240) + 7 * 300);
    expect(c.text).toContain("set by hand: 2 guards (3 sets, 4 TOUGH), 1 healer");
  });
});

describe("boosted squads", () => {
  const spare = (have: number, tier = 3): SquadBoosts => ({ attack: { compound: "XUH2O", tier, have }, ranged_attack: { compound: "XKHO2", tier, have }, heal: { compound: "XLHO2", tier, have }, tough: { compound: "XGHO2", tier, have } });
  const army: Raider[] = Array.from({ length: 3 }, () => ({ attack: 0, ranged: 20, work: 0, heal: 10, hits: 5000 }));

  it("wins a fight no plain squad of the room can, with what the labs can spare", () => {
    expect(SquadPlan.choose(army, 1800).wins).toBe(false);
    const c = SquadPlan.choose(army, 1800, 6, "chase", undefined, 1, spare(3000));
    expect(c.wins).toBe(true);
    expect(c.text).toContain("boosted with");
    const need = SquadPlan.compoundsOf(c.mix, c.forms);
    expect(Object.keys(need).length).toBeGreaterThan(0);
    for (const amount of Object.values(need)) expect(amount).toBeLessThanOrEqual(3000);
    // The compounds are counted in what it costs.
    const energy = (["guard", "defender", "archer", "medic"] as const).reduce((sum, k) => sum + c.mix[k] * SquadPlan.price(k, c.forms[k]), 0);
    expect(c.cost).toBeGreaterThan(energy);
  });

  it("stays plain when the room holds too little, and when a plain squad is cheaper", () => {
    expect(SquadPlan.choose(army, 1300, 6, "chase", undefined, 1, spare(60)).wins).toBe(false);
    const c = SquadPlan.choose(small, 5600, 6, "chase", undefined, 1, spare(3000));
    expect(c.wins).toBe(true);
    expect(SquadPlan.compoundsOf(c.mix, c.forms)).toEqual({});
    expect(c.cost).toBe(SquadPlan.choose(small, 5600).cost);
  });

  it("goes boosted when that is cheaper, compounds counted, and never dearer than the plain squad", () => {
    for (const tier of [1, 3]) {
      const plain = SquadPlan.choose(healers, 800);
      const c = SquadPlan.choose(healers, 800, 6, "chase", undefined, 1, spare(3000, tier));
      expect(c.wins).toBe(true);
      expect(c.cost).toBeLessThanOrEqual(plain.cost);
      expect(SquadPlan.play(healers, c.mix, c.forms, "chase").wins).toBe(true);
    }
  });

  it("counts 30 of the compound a part, and what it is reckoned to be worth", () => {
    const form = { sets: 4, tough: 2, boost: spare(3000) };
    // Close fighter: 2 TOUGH, 6 MOVE, 4 ATTACK.
    expect(SquadPlan.compounds("defender", form)).toEqual({ XUH2O: 120, XGHO2: 60 });
    expect(SquadPlan.price("defender", form)).toBe(4 * 130 + 2 * 60);
    expect(SquadPlan.worth("defender", form)).toBe(640 + 180 * 8 + 6 * 20);
    expect(SquadPlan.worth("defender", { sets: 4, tough: 2 })).toBe(640);
    expect(SquadPlan.stocked(SquadPlan.mix({ defender: 2 }), { ...SquadPlan.full(1300), defender: form })).toBe(true);
    expect(SquadPlan.stocked(SquadPlan.mix({ defender: 2 }), { ...SquadPlan.full(1300), defender: { ...form, boost: spare(200) } })).toBe(false);
    const unit = SquadPlan.unit("defender", form, "a", 1, 1);
    expect(unit.boost).toMatchObject({ attack: 4 });
    expect(unit.tough).toBe(0.3);
  });
});

describe("the part order chosen with the squad", () => {
  it("can put the weapons on both sides of the MOVE parts", () => {
    expect(Bodies.build("defender", 520, 0, "split")).toEqual(["attack", "attack", "move", "move", "move", "move", "attack", "attack"]);
    expect(Bodies.build("guard", 710, 2, "split")).toEqual(["tough", "tough", "attack", "attack", "move", "move", "move", "move", "move", "move", "attack", "ranged_attack"]);
    expect(SquadPlan.body("defender", { sets: 2, tough: 0, order: "split" })).toEqual(["attack", "move", "move", "attack"]);
    expect(SquadPlan.price("defender", { sets: 2, tough: 0, order: "split" })).toBe(260);
  });

  it("keeps MOVE in front where nothing shoots back, and whatever it picks still wins the fight expected", () => {
    // Nothing there can hurt the squad, so the order cannot matter.
    const quiet = SquadPlan.choose(healers.filter((r) => r.heal > 0), 1300);
    expect(quiet.wins).toBe(true);
    expect(quiet.text).not.toContain("both sides");
    const shooters: Raider[] = [
      { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
      { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
    ];
    for (const habit of ["chase", "kite"] as const) {
      for (const capacity of [1300, 2300]) {
        const c = SquadPlan.choose(shooters, capacity, 6, habit);
        expect(c.wins).toBe(true);
        expect(SquadPlan.play(shooters, c.mix, c.forms, habit).wins).toBe(true);
      }
    }
  });

  it("takes the split order only where it does better against the harder group, the enemy stepping away included", () => {
    const shooters: Raider[] = [
      { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
      { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
    ];
    const forms = SquadPlan.full(2300);
    const alone = SquadPlan.order(shooters, SquadPlan.mix({ defender: 2 }), forms, "kite");
    const healed = SquadPlan.order(shooters, SquadPlan.mix({ defender: 2, medic: 2 }), forms, "kite");
    expect(alone.tried).toBe(4);
    expect(alone.changed ? alone.forms.defender.order : undefined).toBe(alone.changed ? "split" : undefined);
    // Healers never change order, and archers are left as they are.
    expect(healed.forms.medic.order).toBeUndefined();
    expect(SquadPlan.order(shooters, SquadPlan.mix({ archer: 2 }), forms, "kite").tried).toBe(0);
  });
});

describe("fighters with HEAL parts of their own", () => {
  it("carry them at the very back, each with a MOVE, for 300 energy the pair", () => {
    expect(Bodies.build("defender", 260 + 300, 0, undefined, 1)).toEqual(["move", "move", "move", "attack", "attack", "heal"]);
    expect(Bodies.build("defender", 260 + 60 + 300, 1, "split", 1)).toEqual(["tough", "attack", "move", "move", "move", "move", "attack", "heal"]);
    const form = SquadPlan.fit("defender", { sets: 10, tough: 0, heal: 2 }, 1300);
    // 1,300 capacity: two HEAL pairs take 600, which leaves five sets.
    expect(form).toEqual({ sets: 5, tough: 0, heal: 2 });
    expect(SquadPlan.price("defender", form)).toBe(5 * 130 + 600);
    expect(SquadPlan.fit("medic", { sets: 2, tough: 0, heal: 2 }, 1300).heal).toBeUndefined();
    expect(SquadPlan.words(SquadPlan.mix({ defender: 1 }), { ...SquadPlan.full(1300), defender: form })).toContain("2 HEAL of its own");
  });

  it("are chosen where the fight would otherwise use up more than they cost, and not beside a healer or against a harmless group", () => {
    // The boosted Invader seen live in W27S22.
    const invader: Raider[] = [{ attack: 2, ranged: 2, work: 0, heal: 0, hits: 1000, tough: 200, soak: 0.7 }];
    const c = SquadPlan.choose(invader, 1300);
    expect(c.wins).toBe(true);
    expect(c.text).toContain("HEAL of its own");
    expect(SquadPlan.play(invader, c.mix, c.forms, "chase").wins).toBe(true);
    const forms = SquadPlan.full(1300);
    expect(SquadPlan.mend(invader, SquadPlan.mix({ defender: 1, medic: 1 }), forms, "chase", 0, 1300).forms).toBeUndefined();
    expect(SquadPlan.mend(healers.filter((r) => r.heal > 0), SquadPlan.mix({ defender: 2 }), forms, "chase", 0, 1300).forms).toBeUndefined();
  });

  it("strike when a foe is beside them and heal when none is, in the battle model", () => {
    const hurt = SquadPlan.unit("defender", { sets: 2, tough: 0, heal: 1 }, "a", 10, 10);
    hurt.hits -= 100;
    const foe = { id: "b", side: 1 as const, x: 10, y: 11, body: ["move" as const], hits: 100 };
    const beside = Playbooks.enemy("chase", 0)({ units: [hurt, foe], towers: [], ramparts: {} }, 0).units.a;
    expect(beside.attack).toBe("b");
    expect(beside.heal).toBeUndefined();
    const far = Playbooks.enemy("chase", 0)({ units: [hurt, { ...foe, y: 20 }], towers: [], ramparts: {} }, 0).units.a;
    expect(far.heal).toBe("a");
    expect(far.attack).toBeUndefined();
  });

  it("does not count on a close fighter alone against a creep that only shoots and can back off", () => {
    // Two boosted Invaders as seen in W29S25: one that strikes, one with
    // three RANGED_ATTACK and no ATTACK.
    const pair = [
      { attack: 2, ranged: 2, work: 1, heal: 0, hits: 1000 },
      { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1000 },
    ];
    const c = SquadPlan.choose(pair, 1800);
    expect(c.wins).toBe(true);
    // Whatever it picks also wins against the shooter keeping its distance.
    expect(SquadPlan.play(pair, c.mix, c.forms, "dodge").wins).toBe(true);
    // The lone close fighter that was sent (8 sets, 2 TOUGH, 1 HEAL) does not,
    // though it wins while the shooter walks up to it.
    const sent = SquadPlan.full(1800);
    const fighter = { ...sent, defender: { ...sent.defender, sets: 8, tough: 2, heal: 1 } };
    const lone = { ...SquadPlan.none(), defender: 1 };
    expect(SquadPlan.given(pair, lone, fighter).wins).toBe(false);
  });
});
