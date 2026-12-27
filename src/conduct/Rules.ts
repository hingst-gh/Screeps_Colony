import { Tuning } from "../config/Tuning";

export type Stance = "neutral" | "cooperative" | "hostile";

// What a player did. Each kind carries a weight (Tuning.ACT_WEIGHT).
export type ActKind = "creep" | "structure" | "controller" | "staging" | "inferred";

// A visiting creep, as the staging rule sees it.
export interface Loiterer {
  roles: string[]; // which of "attack", "ranged_attack", "heal" it carries
  stayed: number; // ticks it has kept within a small area
  parts?: number; // its offensive parts: attack and ranged attack
}

// Computer-run owners. Invaders and Source Keepers always attack, so they
// are always fair targets. "Screeps" owns neutral things such as caravans
// and is never a target.
const ALWAYS_FOUGHT = ["Invader", "Source Keeper"];
const NEVER_FOUGHT = ["Screeps"];

// The conduct rules, each as one small function with no game calls, so
// every rule can be read, tested and changed on its own. Conduct.ts keeps
// the records; this file only decides.
export class Rules {
  // The owner name of the game's Source Keepers.
  static readonly KEEPER = "Source Keeper";
  static readonly INVADER = "Invader";

  static isNpcEnemy(owner: string): boolean {
    return ALWAYS_FOUGHT.includes(owner);
  }

  static isProtectedNpc(owner: string): boolean {
    return NEVER_FOUGHT.includes(owner);
  }

  // RULE: one ordinary hostile act (an attack on a creep) takes
  // HOSTILITY_TO_PEACE_RATIO times as long to fade as cooperation takes to
  // earn. This is how many ticks one point of weight lasts.
  static fadeTicksPerPoint(): number {
    return (Tuning.HOSTILITY_TO_PEACE_RATIO * Tuning.COOPERATIVE_AFTER_PEACE_TICKS) / Tuning.ACT_WEIGHT.creep;
  }

  // RULE: hostility is a weight that hostile acts add to and time wears
  // away. Someone who keeps attacking stays hostile longer, up to a cap.
  static weightNow(record: PlayerMemory, now: number): number {
    const faded = (now - (record.at ?? now)) / Rules.fadeTicksPerPoint();
    return Math.max(0, (record.weight ?? 0) - faded);
  }

  static hostileTicksLeft(record: PlayerMemory, now: number): number {
    return Math.ceil(Rules.weightNow(record, now) * Rules.fadeTicksPerPoint());
  }

  // RULE: a player is Hostile only while they carry weight from their own
  // acts. Otherwise Cooperative if the owner named them an ally or they
  // earned it, else Neutral.
  static stance(record: PlayerMemory | undefined, now: number): Stance {
    if (!record) return "neutral";
    if (Rules.weightNow(record, now) > 0) return "hostile";
    return record.ally || record.earned ? "cooperative" : "neutral";
  }

  // RULE: the weight of an act. Harming buildings counts for more than
  // harming a creep, the controller for most. A death the bot could not
  // see the cause of counts for least.
  static weightOf(kind: ActKind): number {
    return Tuning.ACT_WEIGHT[kind];
  }

  // RULE: the weight after a new act, never above the cap, so that even
  // the worst offender is forgiven eventually.
  static weightAfterAct(record: PlayerMemory, kind: ActKind, now: number): number {
    return Math.min(Tuning.HOSTILITY_MAX_WEIGHT, Rules.weightNow(record, now) + Rules.weightOf(kind));
  }

  // RULE: who the bot may attack. Invaders and Source Keepers always. A
  // player only while Hostile and only inside the bot's territory.
  // Neutral and Cooperative players never, whatever their creeps carry.
  static mayTarget(owner: string, stance: Stance, inTerritory: boolean): boolean {
    if (Rules.isNpcEnemy(owner)) return true;
    if (Rules.isProtectedNpc(owner)) return false;
    return stance === "hostile" && inTerritory;
  }

  // RULE: a Neutral player who has been seen in the bot's rooms for a long
  // time without ever acting hostile becomes Cooperative.
  static earnsCooperation(record: PlayerMemory, now: number): boolean {
    return (
      !record.earned &&
      !record.ally &&
      Rules.weightNow(record, now) === 0 &&
      (record.peace ?? 0) >= Tuning.COOPERATIVE_AFTER_PEACE_TICKS
    );
  }

  // RULE: presence alone is never hostile, with one exception: staging.
  // Combat creeps of several roles that wait in one of our rooms, staying
  // put or circling a small area, are preparing an attack.
  static isStaging(visitors: Loiterer[]): boolean {
    const waiting = visitors.filter((v) => v.roles.length > 0 && v.stayed >= Tuning.STAGING_TICKS);
    const roles = new Set(waiting.flatMap((v) => v.roles));
    return waiting.length >= Tuning.STAGING_MIN_CREEPS && roles.size >= Tuning.STAGING_MIN_ROLES;
  }

  // RULE: staging is only held against Neutral players. A Cooperative
  // player's waiting creeps are trusted; an actual attack by them still
  // makes them Hostile at once.
  static stagingApplies(stance: Stance): boolean {
    return stance === "neutral";
  }

  // RULE: a player who was ever hostile keeps a lasting mark. Whatever
  // their standing now, even Cooperative, they may keep only a limited
  // number of offensive parts waiting in one of our rooms. More than that
  // counts as staging, with one creep or many.
  static overStagingLimit(visitors: Loiterer[]): boolean {
    return Rules.waitingParts(visitors) > Tuning.STAGING_PARTS_ONCE_HOSTILE;
  }

  static waitingParts(visitors: Loiterer[]): number {
    return visitors
      .filter((v) => v.stayed >= Tuning.STAGING_TICKS)
      .reduce((sum, v) => sum + (v.parts ?? 0), 0);
  }

  // RULE (the owner, 2026-12-27): an unknown player's force gets no
  // first shot when it is that large, or able to do significant damage
  // to the base. "Significant" is judged against the room itself: a
  // force the towers cannot hold alone, of at least FORCE_MIN_PARTS
  // fighting parts (so a lone small raider still passes), or any force
  // of FORCE_LARGE_PARTS fighting parts and more. Boosted parts count
  // for what they do. Only held against Neutral players, like staging.
  static isOverwhelming(stance: Stance, parts: number, towersHold: boolean): boolean {
    if (stance !== "neutral") return false;
    return parts >= Tuning.FORCE_LARGE_PARTS || (parts >= Tuning.FORCE_MIN_PARTS && !towersHold);
  }

  static offensiveParts(parts: string[]): number {
    return parts.filter((p) => p === "attack" || p === "ranged_attack").length;
  }

  static combatRoles(parts: string[]): string[] {
    return ["attack", "ranged_attack", "heal"].filter((role) => parts.includes(role));
  }

  // RULE: a body counts as armed when it can hurt creeps or attack a
  // controller. WORK parts do not count: a harvester is not a threat.
  static isArmed(parts: string[]): boolean {
    return parts.some((p) => p === "attack" || p === "ranged_attack" || p === "claim");
  }
}
