import { Tuning } from "../config/Tuning";

export interface ColonyFacts {
  name: string;
  level: number; // controller level
  capacity: number; // spawn energy capacity
  spawns: number;
  threat: number;
}

export interface ClaimContext {
  me: string;
  now: number;
  vacant?: boolean; // named room whose owner's controller goes neutral about when a claimer sent now arrives
  distance: number; // rooms from the nearest colony able to found it
  worked: number; // sources there that one of our colonies harvests
  foreignNeighbour?: string; // a player who owns a room touching it
  avoidUntil?: number; // a failed attempt: not before this tick
  agreed?: boolean; // only set while the owner has named allies: is this room on the agreed list?
  enemy?: number; // rooms to the nearest room owned by a player at war with us
  league?: string[]; // players in our league
  minerals?: string[]; // minerals our colonies already dig
  useful?: string[]; // where only some minerals are worth having (a season's rule): those
  remotes?: number; // sources in the rooms next door that nobody owns, reserves or works
  connected?: boolean; // can a terminal there trade with one of ours? Unknown when not set.
  keepers?: number; // Source Keeper rooms next door
  highway?: number; // rooms to the nearest highway
  rooms?: number; // rooms the account owns now
  designated?: boolean; // the owner has named this room as one to claim (console: designate)
  beside?: string; // a colony of ours that touches it
  strongPair?: boolean; // it and that colony are both strong enough to stand side by side (see ExpansionPlan.strongPair)
  shared?: number; // rooms next door that a colony of ours also has next door: remote rooms it would compete for
  taken?: number; // score points lost for taking a remote mining room from colonies of ours (ExpansionPlan.taken)
}

export interface ClaimChoice {
  room: string;
  parent: string;
  score: number;
  distance: number;
}

// The arithmetic and rules of founding new colonies. Plain data in, plain
// data out.
export class ExpansionPlan {
  // A colony that can found another: it can make a claimer and full-size
  // settlers, and is not fighting for itself.
  static ready(colony: ColonyFacts): boolean {
    return colony.spawns > 0 && colony.level >= Tuning.EXPAND_PARENT_LEVEL && colony.capacity >= Tuning.EXPAND_PARENT_CAPACITY && colony.threat < 2;
  }

  // May this colony send settlers to a young one? Its own threat does
  // not matter: a colony under siege is exactly the one that needs a
  // second room to fall back on.
  static canSend(colony: ColonyFacts): boolean {
    return colony.spawns > 0 && colony.level >= Tuning.EXPAND_PARENT_LEVEL && colony.capacity >= Tuning.EXPAND_PARENT_CAPACITY;
  }

  // A colony that still needs settlers from another: no spawn, or not
  // yet able to make its own miners and haulers.
  static young(colony: ColonyFacts): boolean {
    return colony.spawns === 0 || colony.capacity < Tuning.STAGE2_CAPACITY;
  }

  // Every room within `range` rooms of `from`, with its distance. Rooms
  // the game has walled off from ours (another zone) are left out by
  // `open`, so a room behind such a wall is never counted as near.
  static reach(from: string, range: number, exits: (room: string) => string[], open: (room: string) => boolean): Map<string, number> {
    const found = new Map<string, number>([[from, 0]]);
    let edge = [from];
    for (let step = 1; step <= range; step++) {
      const next: string[] = [];
      for (const room of edge) {
        for (const other of exits(room)) {
          if (found.has(other) || !open(other)) continue;
          found.set(other, step);
          next.push(other);
        }
      }
      edge = next;
    }
    found.delete(from);
    return found;
  }

  // Why a room may not be claimed, or nothing when it may.
  // The tick an owned controller that nobody upgrades goes neutral.
  // Engine (controllers/tick.js): at each downgrade the level drops by
  // one and the next downgrade comes after half that level's time plus
  // one tick; at level 0 the room has no owner.
  //   level: its level now; down: the tick of its next downgrade.
  private static readonly DOWNGRADE: Record<number, number> = { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 };

  static neutralAt(level: number, down: number): number {
    let at = down;
    for (let next = level - 1; next >= 1; next--) at += (ExpansionPlan.DOWNGRADE[next] ?? 0) / 2 + 1;
    return at;
  }

  // When the claimer for such a room should be ordered, so that it
  // stands at the controller a little before it goes neutral.
  //   distance: rooms from the parent; life: a claimer's (600).
  static claimerLeaves(neutral: number, distance: number): number {
    const body = 3; // CLAIM, MOVE, MOVE at least, at 3 ticks a part (CREEP_SPAWN_TIME)
    return neutral - Tuning.CLAIM_WAIT_AT_CONTROLLER - distance * 50 - body * 3;
  }

  // Why a room may not be claimed, or nothing when it may.
  static refusal(intel: RoomIntelMemory | undefined, context: ClaimContext): string | undefined {
    if (!intel) return "nobody has looked at it yet";
    if (context.now - intel.at > Tuning.EXPAND_INTEL_MAX_AGE) return `it was last seen ${context.now - intel.at} ticks ago`;
    if (intel.owner === context.me) return "it is already ours";
    // A room the owner named, whose controller is about to go neutral
    // for want of upgrading: the claimer is on its way in time. Nothing
    // there is attacked; the claim only works once nobody owns it.
    if (intel.owner && !context.vacant) return `${intel.owner} owns it`;
    // RULE: while the owner has allies, only rooms agreed with them.
    if (context.agreed === false && !context.designated) return "it is not on the list of rooms agreed with our allies";
    // RULE: never take a room another player has reserved or works in.
    if (intel.reserver && intel.reserver !== context.me) return `${intel.reserver} has reserved it`;
    // A room someone works in is theirs to keep: creeps that can dig,
    // build or claim, seen there now or lately. A scout looking in, or
    // a creep passing through, takes nothing off the table.
    // In a room the league agreed is ours, that holds for a league
    // partner (we work around them, and the owner asks for the room
    // when we need it), but a player outside the league counts only
    // while their creeps can still be alive.
    const partner = (player: string): boolean => (context.league ?? []).includes(player);
    // A room the owner named is ours by his word with the league: there
    // anyone, a league partner's fighters with WORK parts included,
    // counts only while their creeps can still be alive.
    const memory = (player: string): number => (context.designated || (context.agreed === true && !partner(player)) ? Tuning.EXPAND_AGREED_OTHERS_MEMORY : Tuning.EXPAND_OTHERS_MEMORY);
    const lately = Object.entries(intel.seen ?? {}).filter(([player, tick]) => player !== context.me && context.now - tick <= memory(player));
    if (context.agreed === true && lately.length > 0 && lately.every(([player]) => partner(player))) return `our league partner ${lately.map(([player]) => player).join(" and ")} works there`;
    if (lately.length > 0) return `${lately.map(([player]) => player).join(" and ")} ${lately.length === 1 ? "has" : "have"} worked there in the last ${Tuning.EXPAND_OTHERS_MEMORY} ticks`;
    // RULE: do not settle on another player's doorstep.
    if (context.foreignNeighbour && context.agreed !== true) return `it touches a room ${context.foreignNeighbour} owns`;
    if (!intel.ctrl) return "it has no controller";
    if (intel.lairs > 0) return "it is a Source Keeper room";
    if (intel.core) return "an Invader stronghold stands in it";
    if (intel.sources.length === 0) return "it has no sources";
    // RULE: a claim is scarce while the empire is small. A one-source
    // room gives half a colony's income for a whole slot, and its
    // source can be mined from a room next door without claiming it.
    if (intel.sources.length < 2 && !context.designated && (context.rooms ?? Infinity) < Tuning.EXPAND_ONE_SOURCE_FROM_ROOMS) {
      return `it has one source, and a claim is too scarce for that while we own fewer than ${Tuning.EXPAND_ONE_SOURCE_FROM_ROOMS} rooms (its source can be mined from next door)`;
    }
    // RULE (the owner's): no two claims side by side. A room next door
    // is mined from the colony it touches, and a claim there takes
    // remote rooms from that colony. Two exceptions: the owner names
    // the room himself (as he would in a war of attrition after losing
    // a claim), or both rooms are very strong.
    if (context.beside && !context.designated && !context.strongPair) {
      return `it touches our colony ${context.beside}: claims are spread out, and its sources can be mined from there (designate("ROOM") overrides this)`;
    }
    if (intel.danger !== undefined && intel.danger > context.now) return "armed enemies were seen there";
    if (context.avoidUntil !== undefined && context.avoidUntil > context.now) return `a claim there failed; not tried again before tick ${context.avoidUntil}`;
    return undefined;
  }

  // May a room be claimed right beside one of our colonies? Only when
  // both are very strong: two sources each, a mineral we do not dig
  // yet, and enough free remote sources around the new room that are
  // not also next door to a colony of ours. (Open space and how easy
  // the room is to defend are part of the owner's rule but are not in
  // the scouts' notes yet; until they are, this stays strict.)
  static strongPair(intel: RoomIntelMemory, context: ClaimContext, besideSources: number, ownRemotes: number): boolean {
    return intel.sources.length >= 2 && besideSources >= 2 && ExpansionPlan.newMineral(intel, context) && ownRemotes >= Tuning.EXPAND_REMOTES_COUNTED;
  }

  // What it costs a colony of ours when a room beside it is claimed:
  // so much per source there, more the fewer remote sources the colony
  // has left in its other neighbouring rooms.
  static taken(sources: number, left: number): number {
    const short = Math.max(0, Tuning.EXPAND_REMOTES_PLENTY - left) / Tuning.EXPAND_REMOTES_PLENTY;
    return Math.round(sources * Tuning.EXPAND_SCORE_TAKEN_SOURCE * (1 + 3 * short));
  }

  // How good a room is as a colony. Higher is better.
  static score(intel: RoomIntelMemory, context: ClaimContext): number {
    return (
      intel.sources.length * Tuning.EXPAND_SCORE_SOURCE -
      Math.max(0, context.distance - 1) * Tuning.EXPAND_SCORE_PER_ROOM +
      (context.distance === 1 ? Tuning.EXPAND_SCORE_ADJACENT : 0) -
      context.worked * Tuning.EXPAND_SCORE_WORKED_SOURCE -
      (context.shared ?? 0) * Tuning.EXPAND_SCORE_SHARED_REMOTE -
      (context.taken ?? 0) +
      (ExpansionPlan.newMineral(intel, context) ? Tuning.EXPAND_SCORE_NEW_MINERAL : 0) +
      Math.min(context.remotes ?? 0, Tuning.EXPAND_REMOTES_COUNTED) * Tuning.EXPAND_SCORE_REMOTE -
      (context.connected === false ? Tuning.EXPAND_SCORE_UNCONNECTED : 0) +
      // Later income within reach: a Source Keeper room next door (three
      // rich sources and a mineral), a highway for deposits and power.
      ((context.keepers ?? 0) > 0 ? Tuning.EXPAND_SCORE_KEEPER : 0) +
      ((context.highway ?? Infinity) <= Tuning.EXPAND_HIGHWAY_REACH ? Tuning.EXPAND_SCORE_HIGHWAY : 0) -
      // Every room nearer to an enemy's home than EXPAND_ENEMY_REACH
      // costs: their forces walk, and gather next door.
      Math.max(0, Tuning.EXPAND_ENEMY_REACH - (context.enemy ?? Infinity)) * Tuning.EXPAND_SCORE_ENEMY_ROOM
    );
  }

  static newMineral(intel: RoomIntelMemory, context: ClaimContext): boolean {
    if (intel.min === undefined || context.minerals === undefined || context.minerals.includes(intel.min)) return false;
    return context.useful === undefined || context.useful.includes(intel.min);
  }

  // Sources a colony in this room could dig next door: in rooms seen,
  // with a controller nobody owns or has reserved, no Source Keepers,
  // and no other player's miner beside them.
  static freeRemotes(neighbours: Array<RoomIntelMemory | undefined>, me: string): number {
    let n = 0;
    for (const intel of neighbours) {
      if (!intel || intel.owner || (intel.reserver && intel.reserver !== me) || intel.lairs > 0 || intel.core) continue;
      n += intel.sources.filter((s) => s.p === undefined).length;
    }
    return n;
  }

  // What kind of room this is, from its name alone: a highway (no
  // controller, deposits and power banks), a Source Keeper room, the
  // sector's centre room, or an ordinary one.
  static kind(name: string): "highway" | "keeper" | "centre" | "normal" {
    const m = /^[WE](\d+)[NS](\d+)$/.exec(name);
    if (!m) return "normal";
    const x = Number(m[1]) % 10;
    const y = Number(m[2]) % 10;
    if (x === 0 || y === 0) return "highway";
    if (x === 5 && y === 5) return "centre";
    if (x >= 4 && x <= 6 && y >= 4 && y <= 6) return "keeper";
    return "normal";
  }

  // Rooms from here to the nearest highway, in a straight line.
  static toHighway(name: string): number {
    const m = /^[WE](\d+)[NS](\d+)$/.exec(name);
    if (!m) return Infinity;
    const x = Number(m[1]) % 10;
    const y = Number(m[2]) % 10;
    return Math.min(x, 10 - x, y, 10 - y);
  }

  // Rooms between two rooms in a straight line, from their names alone.
  static apart(a: string, b: string): number {
    const at = (name: string): [number, number] | undefined => {
      const m = /^([WE])(\d+)([NS])(\d+)$/.exec(name);
      if (!m) return undefined;
      return [m[1] === "W" ? -Number(m[2]) - 1 : Number(m[2]), m[3] === "N" ? -Number(m[4]) - 1 : Number(m[4])];
    };
    const p = at(a);
    const q = at(b);
    if (!p || !q) return Infinity;
    return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
  }

  static nearestEnemy(room: string, enemyRooms: string[]): number | undefined {
    if (enemyRooms.length === 0) return undefined;
    return Math.min(...enemyRooms.map((e) => ExpansionPlan.apart(room, e)));
  }

  // The best of the scored rooms; the nearer one, then the name, on a tie.
  static best(choices: ClaimChoice[]): ClaimChoice | undefined {
    return [...choices].sort((a, b) => b.score - a.score || a.distance - b.distance || a.room.localeCompare(b.room))[0];
  }
}
