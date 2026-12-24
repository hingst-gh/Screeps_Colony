// What a siege creep is made of and what it can do, with or without lab
// boosts. Pure numbers: nothing here touches the game.
//
// Tier 0 is no boosts; tiers 1 to 3 multiply a part's effect by 2, 3
// and 4, and cut the damage a TOUGH part takes to 70%, 50% and 30%
// (docs/guide/siege-plan.md, sections 2 and 3).
export type Tier = 0 | 1 | 2 | 3;

export interface SiegeBody {
  tough: number;
  work: number;
  heal: number;
  ranged: number;
  move: number;
}

export interface Arsenal {
  tier: Tier;
  energy: number; // the most one body may cost
  healer: SiegeBody;
  wrecker: SiegeBody;
  ranged: SiegeBody;
}

const PRICE = { tough: 10, work: 100, heal: 250, ranged: 150, move: 50 } as const;
const TOUGH_TAKES = [1, 0.7, 0.5, 0.3] as const;
const MAX_PARTS = 50;
const BOOST_MINERAL = 30; // compound per boosted part
const BOOST_ENERGY = 20; // energy per boosted part, paid at the lab

export class Arsenal {
  static readonly HEAL = 12;
  static readonly HEAL_FAR = 4;
  static readonly DISMANTLE = 50;
  static readonly RANGED = 10;

  static parts(body: SiegeBody): number {
    return body.tough + body.work + body.heal + body.ranged + body.move;
  }

  static cost(body: SiegeBody): number {
    return body.tough * PRICE.tough + body.work * PRICE.work + body.heal * PRICE.heal + body.ranged * PRICE.ranged + body.move * PRICE.move;
  }

  static hits(body: SiegeBody): number {
    return Arsenal.parts(body) * 100;
  }

  // Healing given to a creep next to the healer; a third of it at range.
  static healing(body: SiegeBody, tier: Tier): number {
    return body.heal * Arsenal.HEAL * (tier + 1);
  }

  static wrecking(body: SiegeBody, tier: Tier): number {
    return body.work * Arsenal.DISMANTLE * (tier + 1);
  }

  static shooting(body: SiegeBody, tier: Tier): number {
    return body.ranged * Arsenal.RANGED * (tier + 1);
  }

  // Hits lost to `raw` damage in one tick. Boosted TOUGH parts stand at
  // the front and cut what they take; damage beyond them lands in full.
  static taken(raw: number, body: SiegeBody, tier: Tier): number {
    const factor = TOUGH_TAKES[tier];
    if (factor === 1 || body.tough === 0) return raw;
    const pool = (body.tough * 100) / factor; // raw damage the TOUGH parts soak up
    return raw <= pool ? raw * factor : body.tough * 100 + (raw - pool);
  }

  // Compounds and lab energy to boost one creep, by kind of part.
  static boostCost(body: SiegeBody, tier: Tier): { tough: number; work: number; heal: number; ranged: number; move: number; energy: number } {
    if (tier === 0) return { tough: 0, work: 0, heal: 0, ranged: 0, move: 0, energy: 0 };
    return {
      tough: body.tough * BOOST_MINERAL,
      work: body.work * BOOST_MINERAL,
      heal: body.heal * BOOST_MINERAL,
      ranged: body.ranged * BOOST_MINERAL,
      move: body.move * BOOST_MINERAL,
      energy: Arsenal.parts(body) * BOOST_ENERGY,
    };
  }

  // The biggest bodies a room with this much spawn energy can make.
  // Without boosts every part gets its own MOVE (full speed anywhere off
  // swamp). With boosts one MOVE carries tier + 1 other parts, and up to
  // ten TOUGH parts go in front.
  static of(energy: number, tier: Tier): Arsenal {
    return {
      tier,
      energy,
      healer: Arsenal.build(energy, tier, { heal: 1 }),
      wrecker: Arsenal.build(energy, tier, { work: 1 }),
      ranged: Arsenal.build(energy, tier, { ranged: 4, heal: tier === 0 ? 1 : 2 }),
    };
  }

  // Repeats `unit` as often as energy and the 50 part limit allow.
  private static build(energy: number, tier: Tier, unit: Partial<SiegeBody>): SiegeBody {
    let best: SiegeBody = { tough: 0, work: 0, heal: 0, ranged: 0, move: 0 };
    for (let n = 1; n <= MAX_PARTS; n++) {
      const body: SiegeBody = { tough: 0, work: (unit.work ?? 0) * n, heal: (unit.heal ?? 0) * n, ranged: (unit.ranged ?? 0) * n, move: 0 };
      const working = body.work + body.heal + body.ranged;
      if (tier > 0) body.tough = Math.min(10, Math.floor(working / 3));
      body.move = Math.ceil((working + body.tough) / (tier + 1));
      if (Arsenal.parts(body) > MAX_PARTS || Arsenal.cost(body) > energy) break;
      best = body;
    }
    return best;
  }

  // The body as the game wants it: TOUGH in front, then the working
  // parts, MOVE and HEAL last, since parts are lost from the front.
  static parts_(body: SiegeBody): BodyPartConstant[] {
    const out: BodyPartConstant[] = [];
    const add = (part: BodyPartConstant, n: number): void => {
      for (let i = 0; i < n; i++) out.push(part);
    };
    add("tough", body.tough);
    add("work", body.work);
    add("ranged_attack", body.ranged);
    add("move", body.move);
    add("heal", body.heal);
    return out;
  }

  static describe(body: SiegeBody): string {
    const bits: string[] = [];
    if (body.tough) bits.push(`${body.tough} TOUGH`);
    if (body.work) bits.push(`${body.work} WORK`);
    if (body.ranged) bits.push(`${body.ranged} RANGED`);
    if (body.heal) bits.push(`${body.heal} HEAL`);
    if (body.move) bits.push(`${body.move} MOVE`);
    return bits.join(", ") || "nothing";
  }
}
