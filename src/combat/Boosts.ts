// What a body part is worth in a fight when it has been boosted with a
// lab compound: 2, 3 or 4 times an ordinary part. Counting a boosted
// healer as an ordinary one makes towers fire at creeps that are healed
// in full, so every count of enemy parts goes through here.
// A boosted TOUGH part lets through only part of the damage that lands
// on it: see tough() and ThreatModel.through().
const SOAK: Record<string, number> = { GO: 0.7, GHO2: 0.5, XGHO2: 0.3 };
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

  // Boosted TOUGH parts still alive: the hits they hold, and the share
  // of damage the best of them lets through. Nothing when there are none.
  static tough(body: Array<{ type: string; hits: number; boost?: string | number }>): { hits: number; soak: number } | undefined {
    let hits = 0;
    let soak = 1;
    for (const p of body) {
      if (p.type !== "tough" || p.hits <= 0 || typeof p.boost !== "string" || SOAK[p.boost] === undefined) continue;
      hits += p.hits;
      soak = Math.min(soak, SOAK[p.boost]);
    }
    return hits > 0 ? { hits, soak } : undefined;
  }

  static any(body: Array<{ boost?: string | number }>): boolean {
    return body.some((p) => typeof p.boost === "string");
  }
}
