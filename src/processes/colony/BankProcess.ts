import { Thrift } from "../../kernel/Thrift";
import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { BankCrew, BankOffer, BankVerdict, PowerBankPlan } from "../../power/PowerBankPlan";
import { Conduct } from "../../conduct/Conduct";
import { Intel } from "../../world/Intel";
import { WorldPos } from "../../world/WorldPos";
import { ColonyChild } from "./ColonyChild";

// The resource itself, spelled out: the test world does not define it.
const POWER: RESOURCE_POWER = "power";
import { DepositProcess } from "./DepositProcess";
import { ObserverProcess } from "./ObserverProcess";
import { PowerTuning } from "../../power/PowerTuning";

// Breaks power banks in the highway rooms near the colony and brings the
// power home. One bank at a time: pairs of an attacker and a healer hit
// it, carriers arrive as it breaks, and the power goes into storage for
// the power spawn. A bank another player is working is left to them.
export class BankProcess extends ColonyChild {
  static readonly TYPE = "bank";

  private get job(): BankJobMemory | undefined {
    return this.colony.bank;
  }

  // Why no new bank is started, or nothing when the room is ready.
  static notReady(facts: { level: number; storage: boolean; energy: number; threat: number; siege: boolean; power: number; use: boolean }): string | undefined {
    if (facts.level < Tuning.POWER_BANK_FROM_LEVEL || !facts.storage) return `power banks are worked from controller level ${Tuning.POWER_BANK_FROM_LEVEL}, with storage standing`;
    if (!facts.use) return "the room has neither a power spawn to use power nor a terminal to send it";
    if (facts.threat >= 2 || facts.siege) return "the room is under attack";
    if (facts.energy < Tuning.POWER_BANK_MIN_ENERGY) return `storage holds under ${Tuning.POWER_BANK_MIN_ENERGY} energy`;
    if (facts.power >= Tuning.POWER_STOCK_MAX) return `the room already holds ${facts.power} power, at the cap of ${Tuning.POWER_STOCK_MAX}`;
    return undefined;
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const storage = view.storage;
    const crew = PowerBankPlan.crew(room.energyCapacityAvailable);
    const lines: string[] = [];

    if (!this.job || this.job.phase === "over") {
      const level = room.controller?.level ?? 0;
      if (level < Tuning.POWER_BANK_FROM_LEVEL) {
        // Years away for a young room: look again now and then.
        this.state.summary = `power banks are worked from controller level ${Tuning.POWER_BANK_FROM_LEVEL}, with storage standing`;
        this.retire(storage);
        this.sleep(50);
        return;
      }
      const why =
        BankProcess.notReady({
          level,
          storage: storage !== undefined,
          energy: storage?.store[RESOURCE_ENERGY] ?? 0,
          threat: this.colony.threat,
          siege: (this.colony.siege ?? 0) > Game.time,
          power: (storage?.store[POWER] ?? 0) + (room.terminal?.store[POWER] ?? 0),
          use: room.terminal !== undefined || view.structures.some((s) => s.structureType === "powerSpawn"),
        }) ?? (crew ? Thrift.refusal() : "the spawn cannot make a pair strong enough");
      // Looking for a bank is not needed every tick.
      const due = Game.time >= ((this.state.next as number | undefined) ?? 0);
      if (!why && crew && !due) return this.retire(storage);
      this.state.next = Game.time + PowerTuning.BANK_CHOOSE_TICKS;
      const pick = why || !crew ? undefined : this.choose(crew, lines);
      if (pick) {
        const { offer, verdict } = pick;
        this.colony.bank = {
          room: offer.room,
          x: offer.note.x,
          y: offer.note.y,
          rooms: offer.rooms,
          power: offer.note.p,
          until: offer.note.until,
          pairs: verdict.pairs,
          haulers: verdict.haulers,
          hits: offer.note.h ?? 2000000,
          since: Game.time,
          phase: "break",
        };
        this.decide(`Bank in ${offer.room}: ${offer.note.p} power, ${offer.rooms} rooms away. ${verdict.pairs} pair${verdict.pairs === 1 ? "" : "s"} at once, ${verdict.lives} in all, ${verdict.haulers} carriers; about ${verdict.cost} energy, ${verdict.perPower} for each power`);
      }
      const summary = why ?? (pick ? `breaking the bank in ${pick.offer.room}` : "no power bank worth breaking is known");
      if (this.state.summary !== summary && !pick) this.decide(`Power banks: ${summary}`);
      this.state.summary = summary;
      this.state.lines = lines;
    }

    const job = this.job;
    if (job && job.phase !== "over" && crew) this.work(job, crew);
    this.retire(storage);
  }

  // Judge every bank the notes know of in the highway rooms in reach.
  private choose(crew: BankCrew, lines: string[]): { offer: BankOffer; verdict: BankVerdict } | undefined {
    const home = this.roomName;
    const taken = new Set<string>();
    for (const [name, colony] of Object.entries(Memory.colonies ?? {})) if (name !== home && colony.bank && colony.bank.phase !== "over") taken.add(colony.bank.room);
    const choices: Array<{ offer: BankOffer; verdict: BankVerdict }> = [];
    // Our other rooms that could work a bank now: the nearest one takes it.
    const others = Object.keys(Memory.colonies ?? {})
      .filter((name) => name !== home && (Game.rooms[name]?.controller?.level ?? 0) >= Tuning.POWER_BANK_FROM_LEVEL && !(Memory.colonies?.[name].bank && Memory.colonies[name].bank?.phase !== "over"))
      .map((name) => DepositProcess.highways(name));
    let stale = false;
    for (const [room, rooms] of DepositProcess.highways(home)) {
      const intel = Intel.of(room);
      // Keep the highway rooms looked at: a bank found late is lost.
      const old = Game.time - (intel?.at ?? -Infinity);
      const looking = old > PowerTuning.BANK_LOOK_TICKS && ObserverProcess.ask(room);
      const note = intel?.pb;
      if (!note || note.until <= Game.time) continue;
      // No crew on an old note while an observer can look again first:
      // the bank may be half broken by someone else, or gone.
      if (old > PowerTuning.BANK_NOTE_FRESH_TICKS && (looking || ObserverProcess.ask(room))) {
        lines.push(`${room}: ${note.p} power, last seen ${old} ticks ago; the observer looks again before anything is sent.`);
        stale = true;
        continue;
      }
      if (others.some((reach) => (reach.get(room) ?? Infinity) < rooms)) {
        lines.push(`${room}: ${note.p} power left to another of our rooms, which is nearer.`);
        continue;
      }
      const offer = { room, rooms, note };
      const verdict = PowerBankPlan.judge(offer, crew, Game.time, {
        unsafe: Intel.unsafe(room),
        nogo: (Memory.nogo ?? []).includes(room),
        league: note.by !== undefined && Memory.players?.[note.by]?.league === true,
        taken: taken.has(room),
        ...BankProcess.neighbours(room),
      });
      if (verdict.refusal) lines.push(`${room}: ${note.p} power left alone, ${verdict.refusal}.`);
      else lines.push(`${room}: ${note.p} power, ${rooms} rooms away, ${verdict.perPower} energy for each power.`);
      choices.push({ offer, verdict });
    }
    // With a look still pending, wait for it: it may show a better bank.
    if (stale) {
      this.state.next = Game.time + 2;
      return undefined;
    }
    return PowerBankPlan.best(choices);
  }

  // Other players' rooms near a bank, from the notes: strong ones that
  // could break it too, and any owned by a player who has attacked us.
  static neighbours(room: string): { rivals: number; enemy?: string } {
    let rivals = 0;
    let enemy: string | undefined;
    for (const [name, note] of Object.entries(Intel.all())) {
      if (!note.owner || Game.rooms[name]?.controller?.my) continue;
      const apart = WorldPos.roomsApart(name, room);
      if (apart <= PowerTuning.BANK_ENEMY_RANGE && !Conduct.inLeague(note.owner) && Conduct.isHostile(note.owner)) enemy = note.owner;
      else if (apart <= PowerTuning.BANK_RIVAL_RANGE && (note.lvl ?? 0) >= PowerTuning.BANK_RIVAL_MIN_LEVEL) rivals++;
    }
    return enemy ? { rivals, enemy } : { rivals };
  }

  private end(job: BankJobMemory, why: string): void {
    job.phase = "over";
    job.why = why;
    // The note on this bank is spent: without this a stale note would
    // send the next crew to a bank that is no longer there.
    const intel = Intel.of(job.room);
    if (intel?.pb && intel.pb.x === job.x && intel.pb.y === job.y) delete intel.pb;
    this.decide(`Bank in ${job.room}: ${why}`);
    this.state.summary = `last bank (${job.room}): ${why}`;
    for (const key of ["bankAttacker", "bankHealer", "bankHauler"]) ColonyStore.withdraw(this.roomName, key);
  }

  private work(job: BankJobMemory, crew: BankCrew): void {
    const home = this.roomName;
    const attackers = ColonyStore.byRole(home, "bankAttacker").filter((c) => !c.spawning);
    const healers = ColonyStore.byRole(home, "bankHealer").filter((c) => !c.spawning);
    const haulers = ColonyStore.byRole(home, "bankHauler").filter((c) => !c.spawning);
    const there = Game.rooms[job.room];
    let bank: StructurePowerBank | undefined;
    let loose = 0; // power lying where the bank stood
    if (there) {
      if (Game.time % 10 === 0) Intel.observe(there);
      bank = there.find(FIND_STRUCTURES).find((s) => s.structureType === "powerBank" && s.pos.x === job.x && s.pos.y === job.y) as StructurePowerBank | undefined;
      loose = BankProcess.loose(there, job).reduce((sum, l) => sum + l.amount, 0);
      job.seen = Game.time;
      if (bank) {
        job.hits = bank.hits;
        job.until = Game.time + bank.ticksToDecay;
      } else if (job.phase === "break") {
        if (loose > 0) {
          job.phase = "carry";
          this.decide(`Bank in ${job.room} broke after ${Game.time - job.since} ticks; ${loose} power lies there`);
        } else return this.end(job, "the bank is gone and no power lies there");
      } else if (loose === 0 && haulers.every((h) => h.store.getUsedCapacity() === 0 || h.pos.roomName !== job.room)) {
        return this.end(job, "its power is carried home");
      }
      // Someone else's crew arrived while ours was on its way: leave it
      // to them rather than race or fight for it.
      const rival = bank ? Intel.of(job.room)?.pb?.by : undefined;
      if (rival && attackers.every((a) => a.pos.roomName !== job.room)) return this.end(job, `${rival} is working it now`);
    } else if (job.phase === "break" && Game.time % PowerTuning.BANK_WATCH_TICKS === 0 && ObserverProcess.ask(job.room)) {
      // Nobody of ours is there: the observer keeps an eye on it, so a
      // rival crew or a bank that is gone is known before ours arrives.
    } else if (job.phase === "carry") {
      // Nobody of ours is there any more: done once every carrier is home.
      if (haulers.every((h) => h.store.getUsedCapacity() === 0) && ColonyStore.byRole(home, "bankHauler").every((h) => !h.spawning)) {
        return this.end(job, "its power is carried home");
      }
    } else if (Game.time > job.until + Tuning.POWER_BANK_DECAY_MARGIN) {
      return this.end(job, "it decayed before it broke");
    }
    if (Intel.unsafe(job.room)) return this.end(job, "armed enemies came to that room");
    if (this.colony.threat >= 2 && attackers.length === 0) return this.end(job, "our own room came under attack before the crew left");

    // Who should be alive. An attacker without a healer cannot strike,
    // so a pair counts for as long as the shorter-lived of the two.
    const walk = PowerBankPlan.walk(job.rooms);
    // Youngest first, so the freshest attacker has the freshest healer.
    const byAge = (a: Creep, b: Creep): number => (b.ticksToLive ?? 1500) - (a.ticksToLive ?? 1500) || a.name.localeCompare(b.name);
    attackers.sort(byAge);
    healers.sort(byAge);
    const atBank = attackers.filter((a) => a.pos.roomName === job.room && a.pos.getRangeTo(job.x, job.y) <= 1);
    const striking = Math.min(atBank.length, healers.filter((h) => h.pos.roomName === job.room).length);
    const perTick = striking * crew.attack * 30;
    let pairs = 0;
    if (job.phase === "break") {
      const left = (c: Creep | undefined): number => (c ? (c.ticksToLive ?? 1500) - (c.pos.roomName === job.room ? 0 : walk) : 0);
      const lives = attackers.map((a, i) => Math.min(left(a), left(healers[i])));
      pairs = PowerBankPlan.pairsWanted(job.hits, lives, job.pairs, crew);
    }
    const lead = walk + Tuning.POWER_BANK_PAIR_SPAWN_TICKS;
    for (const [role, reason] of [
      ["bankAttacker", "to break"],
      ["bankHealer", "to keep the attacker alive at"],
    ] as const) {
      if (pairs === 0) ColonyStore.withdraw(home, role);
      else
        ColonyStore.request(home, {
          key: role,
          role,
          kind: role,
          want: pairs,
          // The healer first: it is the slower to make, and the attacker's
          // ticks are the ones that count.
          priority: Tuning.SPAWN_PRIORITY_BANK + (role === "bankHealer" ? 1 : 0),
          lead,
          fullOnly: true,
          by: this.label,
          reason: `${reason} the power bank in ${job.room} (${job.power} power)`,
        });
    }
    const due = job.phase === "carry" ? loose > 0 : PowerBankPlan.haulersDue(job.hits, perTick, job.rooms, job.haulers);
    if (due || this.state.haul === job.since) {
      this.state.haul = job.since; // once called they stay called
      const still = job.phase === "carry" ? Math.ceil(loose / crew.carry) : job.haulers;
      if (still > 0 && (job.phase === "break" || haulers.length === 0))
        ColonyStore.request(home, {
          key: "bankHauler",
          role: "bankHauler",
          kind: "bankHauler",
          want: Math.min(job.haulers, still),
          priority: Tuning.SPAWN_PRIORITY_BANK,
          lead: 0,
          by: this.label,
          reason: `to carry ${job.power} power home from ${job.room}`,
        });
      else ColonyStore.withdraw(home, "bankHauler");
    }

    // Orders.
    const waiting = haulers.filter((h) => h.pos.roomName === job.room && h.pos.getRangeTo(job.x, job.y) <= 6).reduce((sum, h) => sum + h.store.getFreeCapacity(), 0);
    const youngest = Math.max(0, ...atBank.map((a) => a.ticksToLive ?? 1500));
    const hold = bank !== undefined && PowerBankPlan.hold(bank.hits, atBank.length * crew.attack * 30, waiting, job.power, bank.ticksToDecay, youngest);
    attackers.forEach((creep, i) => this.attacker(creep, job, bank, healers[i], hold));
    healers.forEach((creep, i) => this.healer(creep, job, attackers[i] ?? attackers[0]));
    for (const creep of haulers) this.hauler(creep, job, bank !== undefined);
    this.state.summary = job.phase === "break" ? `breaking the bank in ${job.room}: ${job.hits} hits left${hold ? ", holding the last blows for the carriers" : ""}` : `carrying power home from ${job.room}`;
  }

  // Power lying where the bank stood: in its ruin, then on the ground.
  private static loose(room: Room, job: BankJobMemory): Array<{ amount: number; ruin?: Ruin; pile?: Resource }> {
    const found: Array<{ amount: number; ruin?: Ruin; pile?: Resource }> = [];
    for (const ruin of room.find(FIND_RUINS)) {
      const amount = ruin.store[POWER] ?? 0;
      if (amount > 0 && ruin.pos.getRangeTo(job.x, job.y) <= 1) found.push({ amount, ruin });
    }
    for (const pile of room.find(FIND_DROPPED_RESOURCES)) {
      if (pile.resourceType === POWER && pile.pos.getRangeTo(job.x, job.y) <= 2) found.push({ amount: pile.amount, pile });
    }
    return found;
  }

  // Walk to the bank's room. True while still on the way.
  private travel(creep: Creep, job: BankJobMemory, why: string): boolean {
    if (creep.pos.roomName === job.room) {
      if (creep.memory.task?.t === "travel") delete creep.memory.task;
      return false;
    }
    const task = creep.memory.task;
    if (!(task?.t === "travel" && task.room === job.room)) creep.memory.task = { t: "travel", id: "", room: job.room, x: job.x, y: job.y, by: this.label, why };
    return true;
  }

  private attacker(creep: Creep, job: BankJobMemory, bank: StructurePowerBank | undefined, healer: Creep | undefined, hold: boolean): void {
    if (this.travel(creep, job, "walking to the power bank")) return;
    if (!bank) return;
    if (creep.pos.getRangeTo(bank) > 1) {
      creep.moveTo(bank, { reusePath: 10, range: 1, maxRooms: 1 });
      return;
    }
    const range = healer && healer.pos.roomName === creep.pos.roomName ? creep.pos.getRangeTo(healer) : Infinity;
    if (!hold && PowerBankPlan.strike(creep.hits, creep.hitsMax, range)) creep.attack(bank);
  }

  private healer(creep: Creep, job: BankJobMemory, partner: Creep | undefined): void {
    if (this.travel(creep, job, "walking to the power bank with its attacker")) return;
    // The partner first; itself when the partner is whole.
    const target = partner && partner.pos.roomName === creep.pos.roomName && (partner.hits < partner.hitsMax || creep.hits === creep.hitsMax) ? partner : creep;
    if (partner && partner.pos.roomName === creep.pos.roomName && creep.pos.getRangeTo(partner) > 1) creep.moveTo(partner, { reusePath: 5, range: 1, maxRooms: 1 });
    // Alone in the room (its attacker still on the way, or dead): wait
    // near the bank, never on the exit tile it came in by.
    else if ((!partner || partner.pos.roomName !== creep.pos.roomName) && creep.pos.getRangeTo(job.x, job.y) > 3) creep.moveTo(new RoomPosition(job.x, job.y, job.room), { reusePath: 10, range: 3, maxRooms: 1 });
    const range = creep.pos.getRangeTo(target);
    if (range <= 1) creep.heal(target);
    else if (range <= 3) creep.rangedHeal(target);
  }

  private hauler(creep: Creep, job: BankJobMemory, standing: boolean): void {
    const home = this.roomName;
    const here = creep.pos.roomName;
    const carried = creep.store.getUsedCapacity();
    const walk = PowerBankPlan.walk(job.rooms);
    const there = here === job.room ? Game.rooms[job.room] : undefined;
    const loose = there ? BankProcess.loose(there, job) : [];
    const leave = carried > 0 && (creep.store.getFreeCapacity() === 0 || (here === job.room && !standing && loose.length === 0) || (creep.ticksToLive ?? 1500) < walk + 20);
    if (leave || creep.memory.retired) {
      // Homeward. Once turned for home it does not turn back.
      creep.memory.retired = true;
      if (here !== home) {
        const task = creep.memory.task;
        const storage = Game.rooms[home]?.storage;
        if (!(task?.t === "travel" && task.room === home)) creep.memory.task = { t: "travel", id: "", room: home, x: storage?.pos.x, y: storage?.pos.y, by: this.label, why: "carrying power home" };
        return;
      }
      delete creep.memory.task;
      const store = Game.rooms[home]?.storage ?? Game.rooms[home]?.terminal;
      if (!store || carried === 0) return;
      const load = creep.store[POWER] ?? 0;
      const result = creep.transfer(store, POWER);
      if (result === ERR_NOT_IN_RANGE) creep.moveTo(store, { reusePath: 20, range: 1, maxRooms: 1 });
      else if (result === OK) this.state.brought = ((this.state.brought as number | undefined) ?? 0) + load;
      return;
    }
    if (this.travel(creep, job, "walking to the power bank to carry its power home")) return;
    const first = loose[0];
    if (first?.ruin) {
      if (creep.withdraw(first.ruin, POWER) === ERR_NOT_IN_RANGE) creep.moveTo(first.ruin, { reusePath: 5, range: 1, maxRooms: 1 });
    } else if (first?.pile) {
      if (creep.pickup(first.pile) === ERR_NOT_IN_RANGE) creep.moveTo(first.pile, { reusePath: 5, range: 1, maxRooms: 1 });
    } else if (creep.pos.getRangeTo(job.x, job.y) > 4) {
      // Wait close by, out of the fighters' way.
      creep.moveTo(new RoomPosition(job.x, job.y, job.room), { reusePath: 10, range: 4, maxRooms: 1 });
    }
  }

  // Crew with nothing left to do: fighters once the job is over, and
  // carriers once they stand at home with empty hands.
  private retire(storage: StructureStorage | undefined): void {
    const home = this.roomName;
    const job = this.job;
    const over = !job || job.phase === "over";
    for (const role of ["bankAttacker", "bankHealer", "bankHauler"] as const) {
      for (const creep of ColonyStore.byRole(home, role)) {
        if (creep.spawning) continue;
        const fighter = role !== "bankHauler";
        const idle = fighter ? over || job?.phase === "carry" : (over || creep.memory.retired === true) && creep.store.getUsedCapacity() === 0 && (over || creep.pos.roomName === home);
        if (idle) {
          creep.memory.gone = "its power bank is finished";
          creep.suicide();
        } else if (over && !fighter && creep.store.getUsedCapacity() > 0) {
          // The job closed while it was still on its way home.
          creep.memory.retired = true;
          if (job) this.hauler(creep, job, false);
          else if (storage && creep.transfer(storage, POWER) === ERR_NOT_IN_RANGE) creep.moveTo(storage, { reusePath: 20, range: 1 });
        }
      }
    }
  }

  override status(): string {
    return (this.state.summary as string | undefined) ?? "starting";
  }

  explain(): string[] {
    const job = this.job;
    const lines = [`Power banks near ${this.roomName}: ${this.state.summary ?? "not looked yet"}. Power brought home so far: ${this.state.brought ?? 0}.`];
    if (job && job.phase !== "over") lines.push(`  Working ${job.room}: ${job.power} power, ${job.hits} hits left, decays at tick ${job.until}; ${job.pairs} pair${job.pairs === 1 ? "" : "s"} at once, ${job.haulers} carriers.`);
    for (const line of (this.state.lines as string[] | undefined) ?? []) lines.push(`  ${line}`);
    lines.push(
      `Looks at highway rooms within ${Tuning.DEPOSIT_RANGE} rooms, from controller level ${Tuning.POWER_BANK_FROM_LEVEL}, while storage holds ${Tuning.POWER_BANK_MIN_ENERGY} energy and under ${Tuning.POWER_STOCK_MAX} power. A bank is broken when its creeps cost at most ${Tuning.POWER_BANK_MAX_ENERGY_PER_POWER} energy for each power, and never when another player's crew is at it.`,
    );
    return lines;
  }
}
