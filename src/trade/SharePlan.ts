// What one of our rooms holds, for sharing between our own terminals.
export interface ShareRoom {
  room: string;
  stock: Record<string, number>; // storage, terminal and labs together
  energy: number; // energy in storage
  labs: number; // labs standing
  busy: boolean; // already has a send under way
  attacked: boolean; // enemies able to do damage are in the room
  level?: number; // controller level
  factory?: number; // its factory's level (0: a factory without one); none: no factory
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
  feedAbove?: number; // a level 8 room gives energy above this to a room still growing
  feedBelow?: number; // which takes it while it holds less than this
  feedBatch?: number;
  recipes?: Record<string, { level?: number; components: Record<string, number> }>; // the factory recipes
  goodsBatches?: number; // a factory is stocked for this many batches of each of its level's goods
  barKeep?: number; // a room gives bars only above this
  compounds?: string[]; // boost compounds worth having in every room with a lab
  compoundWant?: number; // such a room wants this much of each (twice that under attack)
  compoundKeep?: number; // a room gives only what it holds above this
  compoundBatch?: number;
}
// What a sending room should do about its order this tick.
export type ShareStep = { do: "send" } | { do: "stage"; resource: string; amount: number } | { do: "wait"; why: string };

// Sharing between our own rooms by terminal: who sends what to whom.
// Plain data in, plain data out. Nothing is bought or sold here.
//
// Three needs are served. A room with labs that is short of a base
// mineral gets it from the room that can best spare it; without this a
// room can only make compounds of the one mineral it digs. A room that
// has run out of energy gets some from a room with plenty. And boost
// compounds made in one room reach every room with a lab, a room under
// attack first: its defenders are boosted with what it holds.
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

    // Boost compounds: for each room with a lab and each compound it
    // holds too little of, the room that can best spare it sends some.
    const compounds = (attacked: boolean): void => {
      const list = s.compounds ?? [];
      const want = s.compoundWant ?? 0;
      const keep = s.compoundKeep ?? 0;
      const batch = s.compoundBatch ?? 0;
      if (list.length === 0 || batch <= 0) return;
      const short: Array<{ room: ShareRoom; compound: string; held: number }> = [];
      for (const room of rooms) {
        if (room.labs < 1 || room.attacked !== attacked) continue;
        for (const c of list) if (has(room, c) < (attacked ? 2 * want : want)) short.push({ room, compound: c, held: has(room, c) });
      }
      short.sort((a, b) => a.held - b.held);
      for (const need of short) {
        const key = `${need.room.room}|${need.compound}`;
        if (coming[key]) continue;
        // For a room under attack the giver goes down to what a room
        // wants for itself; otherwise it keeps a full stock.
        const spare = (r: ShareRoom): number => has(r, need.compound) - (attacked ? want : keep);
        const donor = rooms
          .filter((r) => r !== need.room && !used.has(r.room) && !r.attacked && spare(r) > 0 && connected(r.room, need.room.room))
          .sort((a, b) => spare(b) - spare(a))[0];
        if (!donor) continue;
        const amount = Math.min(batch, spare(donor));
        if (amount < 300) continue; // less than ten parts' worth
        used.add(donor.room);
        coming[key] = amount;
        sends.push({ from: donor.room, to: need.room.room, resource: need.compound, amount, why: `${need.room.room} holds ${need.held} ${need.compound}${attacked ? " and is under attack" : ""}; ${donor.room} can spare ${spare(donor)}` });
      }
    };
    // 2. Compounds for a room under attack.
    compounds(true);

    // 3. Base minerals for rooms with labs, the emptiest need first.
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
    // 4. Compounds for the other rooms with a lab.
    compounds(false);

    // 6 (placed before feeding, which is the last resort for a
    //    giver's one send). What a factory with a level needs from
    //    elsewhere: bars of minerals its room does not dig, and the
    //    goods of lower levels made in our other rooms. It is stocked
    //    for a few batches from a room that holds the part and has no
    //    use for it at its own factory's level.
    if (s.recipes && (s.goodsBatches ?? 0) > 0) {
      const uses = (level: number | undefined): Record<string, number> => {
        const out: Record<string, number> = {};
        if (!level) return out;
        for (const recipe of Object.values(s.recipes!)) {
          if (recipe.level !== level) continue;
          for (const [part, n] of Object.entries(recipe.components)) {
            if (part === "energy" || s.minerals.includes(part)) continue;
            out[part] = Math.max(out[part] ?? 0, n);
          }
        }
        return out;
      };
      for (const maker of rooms.filter((r) => (r.factory ?? 0) >= 1 && !r.attacked)) {
        const need = uses(maker.factory);
        for (const part of Object.keys(need).sort()) {
          const want = need[part] * s.goodsBatches!;
          const have = has(maker, part) + (coming[`${maker.room}|${part}`] ?? 0);
          if (have >= need[part]) continue;
          const spare = (r: ShareRoom): number => {
            const own = uses(r.factory)[part];
            const keep = own !== undefined ? own * s.goodsBatches! * 2 : part.endsWith("_bar") ? s.barKeep ?? 0 : 0;
            return has(r, part) - keep;
          };
          const giver = rooms.filter((r) => r !== maker && !used.has(r.room) && !r.attacked && spare(r) >= need[part] - have && connected(r.room, maker.room)).sort((a, b) => spare(b) - spare(a))[0];
          if (!giver) continue;
          const amount = Math.min(spare(giver), want - have);
          used.add(giver.room);
          coming[`${maker.room}|${part}`] = (coming[`${maker.room}|${part}`] ?? 0) + amount;
          sends.push({ from: giver.room, to: maker.room, resource: part, amount, why: `${maker.room}'s level ${maker.factory} factory makes goods from ${part} and holds ${has(maker, part)}` });
        }
      }
    }

    // 5. A room at level 8 can put only 15 energy a tick into its own
    //    controller. What it holds beyond a good stock goes to a room
    //    still growing, the lowest level first, where every energy
    //    upgraded counts in full.
    if (s.feedAbove !== undefined && s.feedBelow !== undefined && (s.feedBatch ?? 0) > 0) {
      const young = rooms.filter((r) => (r.level ?? 8) < 8 && !r.attacked && r.energy < s.feedBelow! && !sends.some((x) => x.to === r.room && x.resource === "energy")).sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.energy - b.energy);
      for (const child of young) {
        const donor = rooms
          .filter((r) => r !== child && (r.level ?? 0) >= 8 && !used.has(r.room) && !r.attacked && r.energy >= s.feedAbove! && connected(r.room, child.room))
          .sort((a, b) => b.energy - a.energy)[0];
        if (!donor) continue;
        used.add(donor.room);
        sends.push({ from: donor.room, to: child.room, resource: "energy", amount: s.feedBatch!, why: `${donor.room} is at level 8 with ${donor.energy} energy; ${child.room} (level ${child.level}) upgrades with it` });
      }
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
