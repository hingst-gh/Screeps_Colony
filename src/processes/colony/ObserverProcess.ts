import { Tuning } from "../../config/Tuning";
import { Intel } from "../../world/Intel";
import { WorldPos } from "../../world/WorldPos";
import { ColonyChild } from "./ColonyChild";

// Works the colony's observer, a level 8 building that shows one room a
// tick, up to ten rooms away, without sending a creep and across the
// walls between zones. Every few ticks it looks at the room within
// reach that has gone unseen longest, and the next tick notes down what
// is there. Rooms it covers are no longer walked by scouts.
//
// Other code may ask for a look at a particular room with
// ObserverProcess.ask(room): such a room is looked at first, on the
// very next tick.
export class ObserverProcess extends ColonyChild {
  static readonly TYPE = "observer";

  // Rooms somebody asked to see, and the tick they asked.
  private static asked = new Map<string, number>();
  // Rooms an observer was pointed at, and when: two observers do not
  // look at the same room in the same few ticks.
  private static taken = new Map<string, number>();
  // Rooms that could not be seen (off the edge of the map), and when.
  private static blind = new Map<string, number>();
  private static posts: { at: number; rooms: string[] } | undefined;

  static forget(): void {
    ObserverProcess.asked.clear();
    ObserverProcess.taken.clear();
    ObserverProcess.blind.clear();
    ObserverProcess.posts = undefined;
  }

  // Our rooms with an observer standing.
  static rooms(): string[] {
    const kept = ObserverProcess.posts;
    if (kept && kept.at === Game.time) return kept.rooms;
    const rooms = Object.values(Game.rooms)
      .filter((room) => room.controller?.my && room.find(FIND_STRUCTURES).some((s) => s.structureType === "observer"))
      .map((room) => room.name);
    ObserverProcess.posts = { at: Game.time, rooms };
    return rooms;
  }

  // Whether one of our observers keeps this room looked at.
  static covers(room: string): boolean {
    return ObserverProcess.rooms().some((post) => WorldPos.roomsApart(post, room) <= Tuning.OBSERVE_RANGE);
  }

  // Ask for a look at a room as soon as an observer in reach is free.
  // Returns false when no observer of ours reaches it.
  static ask(room: string): boolean {
    if (!ObserverProcess.rooms().some((post) => WorldPos.roomsApart(post, room) <= 10)) return false;
    if (!ObserverProcess.asked.has(room)) ObserverProcess.asked.set(room, Game.time);
    return true;
  }

  // Every room name within `range` of a room, itself left out.
  static around(home: string, range: number): string[] {
    const at = WorldPos.roomXY(home);
    if (!at) return [];
    const names: string[] = [];
    for (let dx = -range; dx <= range; dx++) {
      for (let dy = -range; dy <= range; dy++) {
        if (dx !== 0 || dy !== 0) names.push(WorldPos.roomName(at.x + dx, at.y + dy));
      }
    }
    return names;
  }

  // Which room to look at now: one that was asked for, else the room
  // with the oldest note (a room never seen counts as oldest of all).
  //   seenAt: the tick of each room's note, or nothing
  //   skip: rooms not to pick (visible now, taken by another observer, off the map)
  static choose(home: string, range: number, asked: string[], seenAt: (room: string) => number | undefined, skip: (room: string) => boolean): string | undefined {
    const wanted = asked.find((room) => WorldPos.roomsApart(home, room) <= 10 && !skip(room));
    if (wanted) return wanted;
    let best: string | undefined;
    let bestAt = Infinity;
    for (const room of ObserverProcess.around(home, range)) {
      if (skip(room)) continue;
      const at = seenAt(room) ?? -1;
      if (at < bestAt) {
        best = room;
        bestAt = at;
      }
    }
    return best;
  }

  run(): void {
    const room = this.room;
    if (!room) return;
    const observer = room.find(FIND_STRUCTURES).find((s) => s.structureType === "observer") as StructureObserver | undefined;
    if (!observer) {
      this.state.has = false;
      // Nothing to do until level 8: look again now and then.
      this.sleep(100);
      return;
    }
    this.state.has = true;
    const home = this.roomName;

    // What the last look shows, one tick after it was asked for.
    const last = this.state.last as string | undefined;
    if (last) {
      const seen = Game.rooms[last];
      if (seen) {
        if (!seen.controller?.my) Intel.observe(seen);
        this.state.looks = ((this.state.looks as number | undefined) ?? 0) + 1;
      } else {
        ObserverProcess.blind.set(last, Game.time);
      }
      ObserverProcess.asked.delete(last);
      delete this.state.last;
    }

    const asked = [...ObserverProcess.asked.keys()];
    // A room somebody asked for is looked at at once; the round of all
    // rooms in reach moves on every few ticks.
    if (asked.length === 0 && Game.time % Tuning.OBSERVE_EVERY !== 0) return;
    const status = (name: string): string | undefined => {
      try {
        return Game.map.getRoomStatus?.(name)?.status;
      } catch {
        return undefined; // not a room on this map
      }
    };
    const skip = (name: string): boolean => {
      if (Game.rooms[name]) return true;
      const taken = ObserverProcess.taken.get(name);
      if (taken !== undefined && Game.time - taken < 3) return true;
      const blind = ObserverProcess.blind.get(name);
      if (blind !== undefined && Game.time - blind < Tuning.OBSERVE_BLIND_TICKS) return true;
      return Game.map.getRoomStatus !== undefined && (status(name) ?? "closed") === "closed";
    };
    // A name the game refuses (off the edge of the map) is struck off
    // and the next one tried, so the round does not stall on the border.
    for (let attempt = 0; attempt < 20; attempt++) {
      const target = ObserverProcess.choose(home, Tuning.OBSERVE_RANGE, asked, (name) => Intel.of(name)?.at, skip);
      if (!target) return;
      if (observer.observeRoom(target) === OK) {
        ObserverProcess.taken.set(target, Game.time);
        this.state.last = target;
        return;
      }
      ObserverProcess.blind.set(target, Game.time);
      ObserverProcess.asked.delete(target);
    }
  }

  override status(): string {
    if (!this.state.has) return "no observer yet";
    return `${this.state.looks ?? 0} rooms looked at`;
  }

  explain(): string[] {
    if (!this.state.has) return ["The colony has no observer. One is built at controller level 8; until then scouts do the looking."];
    const side = Tuning.OBSERVE_RANGE * 2 + 1;
    return [
      `The observer looks at one room every ${Tuning.OBSERVE_EVERY} ticks: the room within ${Tuning.OBSERVE_RANGE} rooms that has gone unseen longest. That is ${side * side - 1} rooms about every ${(side * side - 1) * Tuning.OBSERVE_EVERY} ticks.`,
      "It sees across zone walls and into any player's room, and costs no creep. Scouts are no longer sent to rooms it covers.",
      `Looked at ${this.state.looks ?? 0} rooms so far${this.state.last ? `; looking at ${this.state.last} now` : ""}. What it found: explain("Intel").`,
    ];
  }
}
