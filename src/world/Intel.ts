import { Conduct } from "../conduct/Conduct";
import { EventReader } from "../conduct/EventReader";
import { Rules } from "../conduct/Rules";
import { Tuning } from "../config/Tuning";
import { RoomView } from "./RoomView";

// What the bot remembers about rooms it does not own: their sources, who
// holds them, who else works there, and whether armed enemies were seen.
// Outposts are chosen from these notes, so a room nobody has looked at is
// never used.
export class Intel {
  static all(): { [room: string]: RoomIntelMemory } {
    if (!Memory.intel) Memory.intel = {};
    return Memory.intel;
  }

  static of(room: string): RoomIntelMemory | undefined {
    return Intel.all()[room];
  }

  // Note down what can be seen in a room right now. Safe to call more than
  // once a tick: the second call changes nothing.
  static observe(room: Room): RoomIntelMemory {
    const notes = Intel.all();
    const old = notes[room.name];
    if (old && old.at === Game.time) return old;

    const view = RoomView.of(room);
    const players = new Set<string>();
    // Players with creeps here that can dig, build or claim. A scout or
    // a creep passing through is not using the room.
    const users = new Set<string>();
    let danger = false;
    let byPlayer = false;
    const npc = { n: 0, attack: 0, ranged: 0, heal: 0, hits: 0 };
    for (const creep of view.hostiles) {
      const owner = creep.owner.username;
      if (Rules.isProtectedNpc(owner)) continue;
      const armed = Rules.offensiveParts(creep.body.map((p) => p.type)) > 0;
      if (Rules.isNpcEnemy(owner)) {
        if (armed) danger = true;
        // What a guard would face: armed ones and their healers.
        const live = (type: BodyPartConstant): number => creep.body.filter((p) => p.type === type && p.hits > 0).length;
        if (armed || live(HEAL) > 0) {
          npc.n++;
          npc.attack += live(ATTACK);
          npc.ranged += live(RANGED_ATTACK);
          npc.heal += live(HEAL);
          npc.hits += creep.hits;
        }
        continue;
      }
      players.add(owner);
      if (creep.body.some((p) => p.type === WORK || p.type === CLAIM)) users.add(owner);
      // An armed creep of a player who has attacked us before is a threat
      // to workers. A Neutral player's armed creep is not: workers carry on.
      if (armed && Conduct.isHostile(owner)) {
        danger = true;
        byPlayer = true;
      }
    }
    // An attack on our creeps here is a hostile act like any other.
    for (const act of EventReader.hostileActs(room, false)) {
      Conduct.record(act.player, room.name, act.what, act.kind);
      danger = true;
      byPlayer = true;
    }

    const controller = room.controller;
    const intel: RoomIntelMemory = {
      at: Game.time,
      sources: view.sources.map((s) => ({
        id: s.id,
        x: s.pos.x,
        y: s.pos.y,
        spots: view.spotsAt(s),
        capacity: s.energyCapacity,
      })),
      lairs: view.structures.filter((s) => s.structureType === STRUCTURE_KEEPER_LAIR).length,
      core: false,
      others: [...players].sort(),
    };
    // Who has worked here, and when: a player between visits still
    // counts as using the room when it is judged for claiming.
    const seen: { [player: string]: number } = {};
    for (const [player, tick] of Object.entries(old?.seen ?? {})) if (Game.time - tick <= Tuning.EXPAND_OTHERS_MEMORY) seen[player] = tick;
    for (const player of users) seen[player] = Game.time;
    if (Object.keys(seen).length > 0) intel.seen = seen;
    const deposits = room.find(FIND_DEPOSITS);
    if (deposits.length > 0) {
      intel.dep = deposits.map((d) => ({ id: d.id, x: d.pos.x, y: d.pos.y, type: d.depositType, cd: d.lastCooldown, until: Game.time + d.ticksToDecay }));
    }
    if (controller?.owner) intel.owner = controller.owner.username;
    if (controller?.reservation) {
      intel.reserver = controller.reservation.username;
      intel.resv = controller.reservation.ticksToEnd;
    }
    if (controller) intel.ctrl = { x: controller.pos.x, y: controller.pos.y };
    const core = view.structures.find((s) => s.structureType === STRUCTURE_INVADER_CORE) as StructureInvaderCore | undefined;
    if (core) {
      intel.core = true;
      intel.coreLvl = core.level;
    }
    if (npc.n > 0) intel.npc = npc;
    if (danger) {
      // A player who attacks comes back; Invaders die of age.
      intel.danger = Game.time + (byPlayer ? Tuning.REMOTE_AVOID_PLAYER_TICKS : Tuning.REMOTE_AVOID_TICKS);
      if (!byPlayer) intel.dnpc = true;
    } else if (old?.danger !== undefined && old.danger > Game.time && !old.dnpc) {
      // A player's armed creeps may only have stepped out: stay away for
      // the full time. Invader creeps do not leave a room, so one seen
      // empty of them is safe again at once.
      intel.danger = old.danger;
    }
    notes[room.name] = intel;
    return intel;
  }

  static unsafe(room: string): boolean {
    const danger = Intel.of(room)?.danger;
    return danger !== undefined && danger > Game.time;
  }
}
