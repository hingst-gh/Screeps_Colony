import { Tuning } from "../config/Tuning";

// A league member's creep, as the gate rules see it.
export interface GateVisitor {
  id: string;
  owner: string;
  x: number;
  y: number;
  armed: boolean; // carries ATTACK, RANGED_ATTACK or CLAIM
  asks: boolean; // said the gate word aloud this tick
}

// What is remembered of a visitor between ticks.
export interface GateStay {
  r: number; // tick it was first seen in the room on this visit
  n?: number; // tick it came near the line (or began asking), while it stays there
}

// Everything that can keep a room's gates shut.
export interface GateWatch {
  mode?: string; // the owner's switch: "off", "unarmed", or nothing for on
  bucket: number;
  strangers: number; // creeps in the room that are neither ours nor a league member's
  threat: number; // the colony's threat level
  war: boolean;
  siege: boolean;
  nextDoor: boolean; // another player's fighting creeps were seen in a room next door lately
}

// The rules of the ally gate, with no game calls, so each can be read and
// tested alone. The game only knows two kinds of rampart: private (only
// our creeps pass) and public (EVERY player's creeps pass). There is no
// "allies only". So a gate is a rampart of the line made public for a
// few ticks, and what keeps strangers out is when it may be public:
// only while no creep of anyone but us and the league is in the room.
// A stranger has to come in over the room's edge, the line stands at
// least two tiles from the edge, and a gate shuts in the same tick the
// order is given, so the gate is private again before a stranger can
// step on it.
export class GatePlan {
  // RULE: gates stay shut, all of them, for any of these reasons. The
  // text is shown by explain("Gates ROOM").
  static shutReason(watch: GateWatch): string | undefined {
    if (watch.mode === "off") return 'the owner switched the gates off (gates("on") turns them on)';
    if (watch.strangers > 0) return `${watch.strangers} creep${watch.strangers === 1 ? "" : "s"} of a player outside the league ${watch.strangers === 1 ? "is" : "are"} in the room`;
    if (watch.threat > 0) return `the room's threat level is ${watch.threat}`;
    if (watch.siege) return "an enemy force was seen here or next door lately";
    if (watch.war) return "we are at war with a player who attacked this room";
    if (watch.nextDoor) return "another player's fighting creeps were seen in a room next door lately";
    if (watch.bucket < Tuning.GATE_MIN_BUCKET) return `the CPU bucket is under ${Tuning.GATE_MIN_BUCKET}: the bot might miss a tick, and a gate must be shut every tick it is not needed`;
    return undefined;
  }

  // The line tiles a creep standing at x,y is let through: those it
  // could step on next, or, a little further off, the nearest ones.
  static nearest(line: number[], x: number, y: number, reach: number): number[] {
    const found: Array<{ t: number; r: number; d: number }> = [];
    for (const t of line) {
      const dx = Math.floor(t / 50) - x;
      const dy = (t % 50) - y;
      const r = Math.max(Math.abs(dx), Math.abs(dy));
      if (r <= reach) found.push({ t, r, d: dx * dx + dy * dy });
    }
    const beside = found.filter((f) => f.r <= 1);
    if (beside.length > 0) return beside.map((f) => f.t);
    const least = Math.min(...found.map((f) => f.d));
    return found.filter((f) => f.d === least).map((f) => f.t);
  }

  // RULE: which gates the league's creeps in the room are given this
  // tick. Returns the tiles and what to remember of each creep.
  //   line: line tiles that can be a gate (a rampart of ours with nothing built under it)
  //   through: the gates of the way across, when the line shuts a road through the room
  static wanted(
    line: number[],
    through: number[],
    visitors: GateVisitor[],
    before: Record<string, GateStay>,
    now: number,
    mode?: string,
  ): { tiles: Map<number, string>; stays: Record<string, GateStay>; refused: string[] } {
    const tiles = new Map<number, string>();
    const stays: Record<string, GateStay> = {};
    const refused: string[] = [];
    for (const v of visitors) {
      const stay: GateStay = { r: before[v.id]?.r ?? now };
      stays[v.id] = stay;
      const crossing = through.length > 0;
      // RULE: an armed creep is let through only where our line shuts a
      // road through the room, so that the league's armies are not
      // blocked, and never when the owner chose "unarmed".
      if (v.armed && (!crossing || mode === "unarmed")) {
        refused.push(`${v.owner}'s armed creep at ${v.x},${v.y}: ${crossing ? 'the owner chose gates("unarmed")' : "the line here shuts no road through the room, so it has no need to come inside"}`);
        continue;
      }
      // RULE: where the line shuts the road, the gates of one way across
      // open for any league creep in the room, for as long as a walk
      // through takes. Its path search treats a private rampart as a
      // wall, so it must see the whole way open before it sets out.
      if (crossing) {
        if (now - stay.r <= Tuning.GATE_THROUGH_TICKS) for (const t of through) tiles.set(t, v.owner);
        else refused.push(`${v.owner}'s creep at ${v.x},${v.y}: in the room for over ${Tuning.GATE_THROUGH_TICKS} ticks, longer than a walk through`);
      }
      // RULE: a creep that walks up to the line, or says the gate word,
      // gets the gates nearest to it. One that stays there longer than
      // GATE_HOLD_TICKS is parked, and gets none until it has left.
      const near = GatePlan.nearest(line, v.x, v.y, v.asks ? 50 : Tuning.GATE_NEAR);
      if (near.length === 0) continue;
      stay.n = before[v.id]?.n ?? now;
      if (now - stay.n > Tuning.GATE_HOLD_TICKS) {
        refused.push(`${v.owner}'s creep at ${v.x},${v.y}: beside the line for over ${Tuning.GATE_HOLD_TICKS} ticks without moving on`);
        continue;
      }
      for (const t of near) tiles.set(t, v.owner);
    }
    return { tiles, stays, refused };
  }

  // The gates of one way across the room for each pair of sides the line
  // shuts apart ("top-bottom"): the line tiles on the shortest walk from
  // one side's exits to the other's.
  //   passable: false for natural walls and for anything built that blocks a creep
  //   gates: line tiles that can be a gate; other line tiles block
  static through(passable: (x: number, y: number) => boolean, line: number[], gates: number[], shut: string[]): number[] {
    const size = 50;
    const names = ["top", "right", "bottom", "left"];
    const side = (x: number, y: number): number => (y === 0 ? 0 : x === size - 1 ? 1 : y === size - 1 ? 2 : x === 0 ? 3 : -1);
    const closed = new Set(line);
    const gate = new Set(gates);
    const open = (t: number): boolean => passable(Math.floor(t / size), t % size) && (!closed.has(t) || gate.has(t));
    const out = new Set<number>();
    for (const pair of shut) {
      const [a, b] = pair.split("-").map((name) => names.indexOf(name));
      if (a < 0 || b < 0) continue;
      const from = new Int32Array(size * size).fill(-2);
      const queue: number[] = [];
      for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
          const t = x * size + y;
          if (side(x, y) === a && open(t)) {
            from[t] = -1;
            queue.push(t);
          }
        }
      }
      let end = -1;
      for (let head = 0; head < queue.length && end < 0; head++) {
        const t = queue[head];
        const x = Math.floor(t / size);
        const y = t % size;
        for (let dx = -1; dx <= 1 && end < 0; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
            const n = nx * size + ny;
            if (from[n] !== -2 || !open(n)) continue;
            from[n] = t;
            if (side(nx, ny) === b) {
              end = n;
              break;
            }
            queue.push(n);
          }
        }
      }
      for (let t = end; t >= 0; t = from[t]) if (gate.has(t)) out.add(t);
    }
    return [...out];
  }
}
