import { Point } from "../hauling/Matcher";

// What the bot knows of one lab, as plain data.
export interface LabState {
  id: string;
  x: number;
  y: number;
  mineral?: string; // what it holds, if anything
  amount: number;
  energy: number;
  cooldown: number;
}
// The game's REACTIONS table: REACTIONS[a][b] is what a and b make.
export type Reactions = Record<string, Record<string, string>>;
export interface Reaction {
  a: string;
  b: string;
  product: string;
}
// A move for the keeper. Places are "storage", "terminal" or "lab:<id>".
export interface LabJob {
  from: string;
  to: string;
  resource: string;
  amount: number;
  why: string;
}
export interface LabRoles {
  feeders?: [LabState, LabState];
  outputs: LabState[];
}
export interface LabDeskState {
  labs: LabState[];
  roles: LabRoles;
  reaction?: Reaction;
  // Labs set aside to boost creeps: what each must hold.
  boosts: Record<string, { compound: string; amount: number }>;
  storage?: Record<string, number>;
  terminal?: Record<string, number>;
  batch: number; // how much of a reagent a feeder is given at a time
  low: number; // a feeder under this is topped up
  unloadAt: number; // an output lab holding this much is emptied
}

// The arithmetic of labs: where they stand, which feed and which
// receive, what to make next, and what the keeper carries. Plain data
// in, plain data out.
//
// Labs work in threes: two feeders hold the reagents, and any lab within
// two tiles of both turns them into the product. So the labs stand in
// one block in which every lab is within two tiles of the two in the
// middle.
export class LabPlan {
  // The block: 4 by 4 tiles. Ten labs in the order they are built (the
  // first two are the feeders), with a lane of four tiles left open
  // across it so the keeper reaches every lab. Offsets from the block's
  // top-left tile.
  static readonly STAMP: Point[] = [
    { x: 1, y: 1 },
    { x: 2, y: 2 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: 2 },
    { x: 2, y: 0 },
    { x: 1, y: 3 },
    { x: 3, y: 1 },
    { x: 2, y: 3 },
    { x: 3, y: 2 },
  ];
  static readonly LANE: Point[] = [
    { x: 0, y: 3 },
    { x: 1, y: 2 },
    { x: 2, y: 1 },
    { x: 3, y: 0 },
  ];

  // The tiles of the block that must be free: labs and lane.
  static tiles(at: Point): Point[] {
    return [...LabPlan.STAMP, ...LabPlan.LANE].map((p) => ({ x: at.x + p.x, y: at.y + p.y }));
  }

  // Where the block goes: the free place nearest to storage, not
  // touching it (those tiles belong to the link, terminal and factory),
  // and no further than `most` tiles away. Returns its top-left tile.
  static block(storage: Point, isFree: (x: number, y: number) => boolean, most = 8): Point | undefined {
    let best: Point | undefined;
    let bestRange = Infinity;
    for (let x = Math.max(1, storage.x - most - 3); x <= Math.min(45, storage.x + most); x++) {
      for (let y = Math.max(1, storage.y - most - 3); y <= Math.min(45, storage.y + most); y++) {
        const tiles = LabPlan.tiles({ x, y });
        const nearest = Math.min(...tiles.map((t) => Math.max(Math.abs(t.x - storage.x), Math.abs(t.y - storage.y))));
        const furthest = Math.max(...tiles.map((t) => Math.max(Math.abs(t.x - storage.x), Math.abs(t.y - storage.y))));
        if (nearest < 2 || furthest > most || furthest >= bestRange) continue;
        if (!tiles.every((t) => isFree(t.x, t.y))) continue;
        best = { x, y };
        bestRange = furthest;
      }
    }
    return best;
  }

  // Which two labs feed: the pair with the most other labs within two
  // tiles of both. Fewer than three labs cannot react at all.
  static roles(labs: LabState[]): LabRoles {
    const near = (a: LabState, b: LabState): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 2;
    let best: [LabState, LabState] | undefined;
    let most = 0;
    for (let i = 0; i < labs.length; i++) {
      for (let j = i + 1; j < labs.length; j++) {
        if (!near(labs[i], labs[j])) continue;
        const served = labs.filter((l) => l !== labs[i] && l !== labs[j] && near(l, labs[i]) && near(l, labs[j])).length;
        if (served > most) {
          most = served;
          best = [labs[i], labs[j]];
        }
      }
    }
    if (!best) return { outputs: [] };
    const [a, b] = best;
    return { feeders: best, outputs: labs.filter((l) => l !== a && l !== b && near(l, a) && near(l, b)) };
  }

  // What each compound is made of.
  static recipes(table: Reactions): Record<string, [string, string]> {
    const made: Record<string, [string, string]> = {};
    for (const a of Object.keys(table)) for (const b of Object.keys(table[a])) if (!made[table[a][b]]) made[table[a][b]] = [a, b];
    return made;
  }

  // What to make next: the first goal the room holds less of than
  // `target`, or whatever that goal is waiting for. A reaction is only
  // chosen when the room holds at least `least` of both reagents.
  static next(goals: string[], target: number, least: number, stock: Record<string, number>, recipes: Record<string, [string, string]>): Reaction | undefined {
    const has = (r: string): number => stock[r] ?? 0;
    const find = (product: string, depth: number): Reaction | undefined => {
      const parts = recipes[product];
      if (!parts || depth > 4) return undefined; // a mineral: it is dug, not made
      const [a, b] = parts;
      if (has(a) >= least && has(b) >= least) return { a, b, product };
      for (const part of parts) {
        if (has(part) >= least) continue;
        const sub = find(part, depth + 1);
        if (sub) return sub;
      }
      return undefined;
    };
    for (const goal of goals) {
      if (has(goal) >= target) continue;
      const reaction = find(goal, 0);
      if (reaction) return reaction;
    }
    return undefined;
  }

  // Which lab boosts with which compound. Output labs are taken first,
  // from the last one built, so that reactions lose as little as
  // possible; feeders only when there are more compounds than outputs.
  static assign(labs: LabState[], roles: LabRoles, compounds: Array<{ compound: string; amount: number }>): Record<string, { compound: string; amount: number }> {
    const order = [...roles.outputs].reverse();
    for (const lab of [...labs].reverse()) if (!order.includes(lab)) order.push(lab);
    const taken: Record<string, { compound: string; amount: number }> = {};
    const wanted = [...compounds].sort((a, b) => (a.compound < b.compound ? -1 : 1));
    for (const want of wanted) {
      // A lab that already holds the compound keeps the job.
      const lab = order.find((l) => !taken[l.id] && l.mineral === want.compound) ?? order.find((l) => !taken[l.id]);
      if (!lab) break;
      taken[lab.id] = { compound: want.compound, amount: Math.min(3000, want.amount) };
    }
    return taken;
  }

  // The keeper's moves for the labs, the most pressing first.
  static jobs(state: LabDeskState): LabJob[] {
    const jobs: LabJob[] = [];
    const has = (stock: Record<string, number> | undefined, r: string): number => stock?.[r] ?? 0;
    const home = state.storage ? "storage" : state.terminal ? "terminal" : undefined;
    if (!home) return jobs;
    const source = (r: string): { place: string; amount: number } | undefined =>
      has(state.storage, r) > 0 ? { place: "storage", amount: has(state.storage, r) } : has(state.terminal, r) > 0 ? { place: "terminal", amount: has(state.terminal, r) } : undefined;
    const at = (lab: LabState): string => `lab:${lab.id}`;

    // 1. Labs set aside for boosting: the compound, and energy to apply it.
    // RULE: every compound gets a first load and its energy before any
    // lab is topped up. A squad needs all its compounds; with the labs
    // filled one after the other, the last compound never came while the
    // first was topped up again for every creep that took some. (Seen
    // in a practice siege: five compounds, GO never reached a lab.)
    const ranked: Array<{ rank: number; job: LabJob }> = [];
    for (const lab of state.labs) {
      const boost = state.boosts[lab.id];
      if (!boost) continue;
      if (lab.mineral && lab.mineral !== boost.compound && lab.amount > 0) {
        ranked.push({ rank: 0, job: { from: at(lab), to: home, resource: lab.mineral, amount: lab.amount, why: `making room for ${boost.compound}, to boost a creep` } });
        continue;
      }
      const from = source(boost.compound);
      if (lab.amount < boost.amount && from) {
        ranked.push({ rank: lab.amount === 0 ? 1 : 3, job: { from: from.place, to: at(lab), resource: boost.compound, amount: Math.min(boost.amount - lab.amount, from.amount), why: "to boost a creep" } });
      }
      const energy = Math.ceil(boost.amount / 30) * 20;
      const fuel = source("energy");
      if (lab.energy < energy && fuel) ranked.push({ rank: 2, job: { from: fuel.place, to: at(lab), resource: "energy", amount: Math.min(2000 - lab.energy, fuel.amount), why: "a lab spends energy on every part it boosts" } });
    }
    ranked.sort((a, b) => a.rank - b.rank);
    for (const r of ranked) jobs.push(r.job);

    // 2. Feeders: the two reagents of what is being made.
    const feeders = state.roles.feeders ?? [];
    feeders.forEach((lab, i) => {
      if (state.boosts[lab.id]) return;
      const want = state.reaction ? [state.reaction.a, state.reaction.b][i] : undefined;
      if (lab.mineral && lab.mineral !== want && lab.amount > 0) {
        jobs.push({ from: at(lab), to: home, resource: lab.mineral, amount: lab.amount, why: want ? `making room for ${want}` : "nothing is being made" });
        return;
      }
      const from = want ? source(want) : undefined;
      if (want && lab.amount < state.low && from) {
        jobs.push({ from: from.place, to: at(lab), resource: want, amount: Math.min(state.batch - lab.amount, from.amount), why: `to make ${state.reaction!.product}` });
      }
    });

    // 3. Output labs: emptied when full enough, or when they hold
    //    something other than what is being made.
    for (const lab of state.roles.outputs) {
      if (state.boosts[lab.id] || !lab.mineral || lab.amount === 0) continue;
      if (lab.mineral !== state.reaction?.product || lab.amount >= state.unloadAt) {
        jobs.push({ from: at(lab), to: home, resource: lab.mineral, amount: lab.amount, why: `${lab.mineral} made in the labs goes to ${home}` });
      }
    }
    return jobs;
  }
}
