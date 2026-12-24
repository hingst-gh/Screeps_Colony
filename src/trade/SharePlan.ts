// What one of our rooms holds, for sharing between our own terminals.
export interface ShareRoom {
  room: string;
  stock: Record<string, number>; // storage, terminal and labs together
  energy: number; // energy in storage
  labs: number; // labs standing
  busy: boolean; // already has a send under way
  attacked: boolean; // enemies able to do damage are in the room
}
export interface ShareSend {
  from: string;
  to: string;
  resource: string;
  amount: number;
  why: string;
}
export interface ShareSettings {
  minerals: string[]; // the base minerals labs start from
  mineralWant: number; // a room with labs wants at least this much of each
  mineralKeep: number; // a room with labs gives only what it holds above this
  mineralKeepNoLabs: number; // a room without labs keeps this much
  mineralBatch: number;
  energyLow: number; // a room with less than this in storage is helped
  energyHigh: number; // a room gives energy only above this
  energyBatch: number;
}
// What a sending room should do about its order this tick.
export type ShareStep = { do: "send" } | { do: "stage"; resource: string; amount: number } | { do: "wait"; why: string };

// Sharing between our own rooms by terminal: who sends what to whom.
// Plain data in, plain data out. Nothing is bought or sold here.
//
// Two needs are served. A room with labs that is short of a base
// mineral gets it from the room that can best spare it; without this a
// room can only make compounds of the one mineral it digs. And a room
// that has run out of energy gets some from a room with plenty.
export class SharePlan {
  // At most one send per sending room. `connected` says whether two
  // rooms' terminals can reach each other this tick (terminal nodes).
  static sends(rooms: ShareRoom[], connected: (a: string, b: string) => boolean, s: ShareSettings): ShareSend[] {
    const sends: ShareSend[] = [];
    const used = new Set<string>(rooms.filter((r) => r.busy).map((r) => r.room));
    const coming: Record<string, number> = {}; // room|resource already promised this round
    const has = (r: ShareRoom, resource: string): number => r.stock[resource] ?? 0;

    // 1. Energy for a room that has run dry, the driest first. A room
    //    under attack counts as dry at twice the mark: its tower and
    //    spawns live on it.
    const dry = rooms.filter((r) => r.energy < (r.attacked ? 2 * s.energyLow : s.energyLow)).sort((a, b) => a.energy - b.energy);
    for (const poor of dry) {
      const donor = rooms
        .filter((r) => r !== poor && !used.has(r.room) && !r.attacked && r.energy >= s.energyHigh && connected(r.room, poor.room))
        .sort((a, b) => b.energy - a.energy)[0];
      if (!donor) continue;
      used.add(donor.room);
      sends.push({ from: donor.room, to: poor.room, resource: "energy", amount: s.energyBatch, why: `${poor.room} has ${poor.energy} energy in storage${poor.attacked ? " and is under attack" : ""}; ${donor.room} has ${donor.energy}` });
    }

    // 2. Base minerals for rooms with labs, the emptiest need first.
    const needs: Array<{ room: ShareRoom; mineral: string; held: number }> = [];
    for (const room of rooms) {
      if (room.labs < 3) continue;
      for (const mineral of s.minerals) if (has(room, mineral) < s.mineralWant) needs.push({ room, mineral, held: has(room, mineral) });
    }
    needs.sort((a, b) => a.held - b.held);
    for (const need of needs) {
      const key = `${need.room.room}|${need.mineral}`;
      if (coming[key]) continue;
      const spare = (r: ShareRoom): number => has(r, need.mineral) - (r.labs >= 3 ? s.mineralKeep : s.mineralKeepNoLabs);
      const donor = rooms
        .filter((r) => r !== need.room && !used.has(r.room) && spare(r) > 0 && connected(r.room, need.room.room))
        .sort((a, b) => spare(b) - spare(a))[0];
      if (!donor) continue;
      const amount = Math.min(s.mineralBatch, spare(donor));
      if (amount < 100) continue; // not worth a terminal's cooldown
      used.add(donor.room);
      coming[key] = amount;
      sends.push({ from: donor.room, to: need.room.room, resource: need.mineral, amount, why: `${need.room.room}'s labs hold ${need.held} ${need.mineral}; ${donor.room} can spare ${spare(donor)}` });
    }
    return sends;
  }

  // What the sending room does this tick: send when the terminal holds
  // the goods and the energy the send costs, otherwise have the keeper
  // bring what is missing from storage.
  static step(order: { resource: string; amount: number }, terminal: Record<string, number>, storage: Record<string, number>, cost: number, cooldown: number): ShareStep {
    const inTerminal = (r: string): number => terminal[r] ?? 0;
    const inStorage = (r: string): number => storage[r] ?? 0;
    const needEnergy = order.resource === "energy" ? order.amount + cost : cost;
    const missing = order.resource === "energy" ? 0 : order.amount - inTerminal(order.resource);
    if (missing > 0) {
      if (inStorage(order.resource) <= 0) return { do: "wait", why: `storage holds no more ${order.resource}` };
      return { do: "stage", resource: order.resource, amount: Math.min(missing, inStorage(order.resource)) };
    }
    if (inTerminal("energy") < needEnergy) {
      if (inStorage("energy") <= 0) return { do: "wait", why: "no energy in storage to pay for the send" };
      return { do: "stage", resource: "energy", amount: Math.min(needEnergy - inTerminal("energy"), inStorage("energy")) };
    }
    if (cooldown > 0) return { do: "wait", why: `the terminal rests for ${cooldown} more ticks` };
    return { do: "send" };
  }
}
