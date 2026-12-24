// What a body part is worth in a fight when it has been boosted with a
// lab compound: 2, 3 or 4 times an ordinary part. Counting a boosted
// healer as an ordinary one makes towers fire at creeps that are healed
// in full, so every count of enemy parts goes through here.
// (TOUGH boosts, which cut the damage a creep takes, are not counted yet.)
const WORTH: Record<string, Record<string, number>> = {
  heal: { LO: 2, LHO2: 3, XLHO2: 4 },
  attack: { UH: 2, UH2O: 3, XUH2O: 4 },
  ranged_attack: { KO: 2, KHO2: 3, XKHO2: 4 },
  work: { ZH: 2, ZH2O: 3, XZH2O: 4 }, // dismantling
};

export class Boosts {
  // Working parts of a kind, each counted at its boosted worth.
  static parts(body: Array<{ type: string; hits: number; boost?: string | number }>, type: string): number {
    let n = 0;
    for (const p of body) {
      if (p.type !== type || p.hits <= 0) continue;
      n += typeof p.boost === "string" ? (WORTH[type]?.[p.boost] ?? 1) : 1;
    }
    return n;
  }

  static any(body: Array<{ boost?: string | number }>): boolean {
    return body.some((p) => typeof p.boost === "string");
  }
}
