import { GameEvent, HostileAct, HostileActs, Party } from "./HostileActs";

// Reads a visible room's event log for hostile acts against us.
export class EventReader {
  // ours: whether the bot owns the room. Roads and containers have no
  // owner; in a room we own they are ours, anywhere else they are nobody's.
  static hostileActs(room: Room, ours: boolean): HostileAct[] {
    const resolve = (id: string): Party | null => {
      const object = Game.getObjectById(id as Id<_HasId>) as unknown as
        | { my?: boolean; owner?: { username: string }; structureType?: string }
        | null;
      if (!object) return null;
      const kind = object.structureType ?? "creep";
      if (object.my === undefined) return { mine: ours && object.owner === undefined, kind };
      return { mine: object.my, owner: object.owner?.username, kind };
    };
    return HostileActs.fromEvents(
      room.getEventLog() as unknown as GameEvent[],
      resolve,
      { attack: EVENT_ATTACK, attackController: EVENT_ATTACK_CONTROLLER, hitBack: EVENT_ATTACK_TYPE_HIT_BACK },
      ours,
    );
  }
}
