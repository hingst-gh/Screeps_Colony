import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";

export type SpawnDecision =
  | { action: "spawn"; request: SpawnRequest; body: BodyPartConstant[]; reason: string; fill?: SpawnRequest }
  | { action: "wait"; request: SpawnRequest; reason: string }
  | { action: "none" };

// Decides what a spawn should make next. Plain data in, a decision out.
export class SpawnChoice {
  // requests: every standing wish. alive: how many creeps fill each wish.
  // energy: what the room has now. capacity: what it can hold.
  // waited: how many ticks the top wish has already been waiting.
  // mayFill: while the top wish waits for energy, may one small creep
  //   from further down be made? (Once for each wait.)
  static pick(
    requests: SpawnRequest[],
    alive: Record<string, number>,
    energy: number,
    capacity: number,
    waited: number,
    mayFill = false,
  ): SpawnDecision {
    const decision = SpawnChoice.top(requests, alive, energy, capacity, waited);
    if (decision.action !== "wait" || !mayFill) return decision;
    return SpawnChoice.fill(requests, alive, energy, capacity, decision.request) ?? decision;
  }

  // The crews that bring energy in. A wish of theirs that waits for
  // energy is never made to wait longer for a creep further down.
  static readonly ENERGY_ROLES: string[] = ["pioneer", "miner", "hauler", "remoteMiner", "remoteHauler", "reserver", "lairDigger", "keeper", "hunter"];

  // RULE: a spawn that waits for energy for its top wish stands idle,
  // and everything below waits with it. On a busy home some wish is
  // always open, so a wish at the bottom was never made at all (Sim
  // Lab: a siege's 90 energy probe waited 1,500 ticks at a level 8
  // home). One small creep from further down is made meanwhile: cheap
  // enough to set the top wish back a few ticks, and quick enough to
  // have left the spawn before the energy is there.
  private static fill(requests: SpawnRequest[], alive: Record<string, number>, energy: number, capacity: number, top: SpawnRequest): SpawnDecision | undefined {
    if (top.priority >= Tuning.SPAWN_URGENT_PRIORITY || SpawnChoice.ENERGY_ROLES.includes(top.role)) return undefined;
    const below = requests
      .filter((r) => r.key !== top.key && (alive[r.key] ?? 0) < r.want)
      .sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
    for (const r of below) {
      const body = Bodies.build(r.kind, Math.min(capacity, r.max ?? capacity), r.tough, r.order, r.heal);
      const cost = Bodies.cost(body);
      if (body.length === 0 || cost > energy || cost > Tuning.SPAWN_FILL_ENERGY || body.length * 3 > Tuning.SPAWN_FILL_TICKS) continue;
      return { action: "spawn", request: r, body, reason: `a small creep (${cost} energy, ${body.length * 3} ticks) while the spawn waits for energy for a ${top.role}`, fill: top };
    }
    return undefined;
  }

  private static top(
    requests: SpawnRequest[],
    alive: Record<string, number>,
    energy: number,
    capacity: number,
    waited: number,
  ): SpawnDecision {
    const short = requests
      .filter((r) => (alive[r.key] ?? 0) < r.want)
      .sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
    const top = short[0];
    if (!top) return { action: "none" };

    // A wish may ask for a body smaller than the room could make.
    const limit = Math.min(capacity, top.max ?? capacity);
    const full = Bodies.build(top.kind, limit, top.tough, top.order, top.heal);
    const now = Bodies.build(top.kind, Math.min(energy, limit), top.tough, top.order, top.heal);
    const fullCost = Bodies.cost(full);

    // Enough for the best body this room can make: go.
    if (full.length > 0 && energy >= fullCost) {
      return { action: "spawn", request: top, body: full, reason: "full-size body" };
    }
    // Urgent, or patience has run out: take whatever body is affordable.
    const urgent = top.priority >= Tuning.SPAWN_URGENT_PRIORITY;
    const tired = waited >= Tuning.SPAWN_PATIENCE;
    if (top.fullOnly) {
      // Energy is not arriving: a hauler that waits behind may be the
      // very one that would fill the extensions, so it goes first. Other
      // wishes stay behind, or they would spend what is being saved.
      const hauler = short.slice(1).filter((r) => r.kind === "hauler" || r.kind === "roadHauler");
      if (waited >= Tuning.FULL_SIZE_PATIENCE && hauler.length > 0) {
        const next = SpawnChoice.top(hauler, alive, energy, capacity, Math.max(waited, Tuning.SPAWN_PATIENCE));
        if (next.action === "spawn") return { ...next, reason: `${next.reason}; ahead of ${top.key}, which has waited ${waited} ticks for full size` };
      }
      return { action: "wait", request: top, reason: `only worth making at full size: ${energy} of ${fullCost} energy` };
    }
    if (now.length > 0 && (urgent || tired)) {
      return {
        action: "spawn",
        request: top,
        body: now,
        reason: urgent ? "urgent, so a smaller body now" : `waited ${waited} ticks, so a smaller body now`,
      };
    }
    return {
      action: "wait",
      request: top,
      reason:
        now.length === 0 && (urgent || tired)
          ? `needs ${Bodies.minimumCost(top.kind)} energy, has ${energy}`
          : `saving for a full-size body: ${energy} of ${fullCost} energy`,
    };
  }
}
