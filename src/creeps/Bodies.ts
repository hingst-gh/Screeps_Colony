import { Arsenal } from "../siege/Arsenal";
import { Tuning } from "../config/Tuning";
import { KeeperPlan } from "../keepers/KeeperPlan";

export type BodyKind = "worker" | "mason" | "miner" | "linkMiner" | "hauler" | "smallHauler" | "roadHauler" | "upgrader" | "defender" | "archer" | "remoteMiner" | "reservedMiner" | "reserver" | "claimer" | "guard" | "medic" | "scout" | "mineralMiner" | "keeper" | "depositMiner" | KeeperBodyKind | BankBodyKind | SiegeBodyKind;

const COST: Record<string, number> = { work: 100, carry: 50, move: 50, attack: 80, ranged_attack: 150, heal: 250, tough: 10, claim: 600 };

// Recipes for creep bodies. Each takes the energy the spawn may spend and
// returns the biggest body of that kind it can afford, or nothing when even
// the smallest is too expensive.
export class Bodies {
  static cost(body: BodyPartConstant[]): number {
    return body.reduce((sum, part) => sum + (COST[part] ?? 0), 0);
  }

  static minimumCost(kind: BodyKind): number {
    if (kind === "remoteMiner" || kind === "reservedMiner") return 200;
    if (kind === "reserver" || kind === "claimer") return 650;
    if (kind === "roadHauler") return 300;
    if (kind === "scout") return 50;
    if (kind.startsWith("siegeBounce")) return 50;
    if (kind === "siegeRaid") return 500;
    if (kind === "siegeBlock") return 650;
    if (kind.startsWith("siegeWrecker")) return 150;
    if (kind.startsWith("siegeHealer")) return 300;
    if (kind.startsWith("siegeRanged")) return 200;
    if (kind === "guard") return 130;
    if (kind === "archer" || kind === "mason") return 200;
    if (kind === "medic") return 300;
    if (kind === "mineralMiner") return 350;
    if (kind === "linkMiner") return 800;
    if (kind === "keeper") return 150;
    if (kind === "depositMiner") return 650;
    if (kind === "bankAttacker") return 430;
    if (kind === "bankHealer") return 600;
    if (kind === "bankHauler") return 100;
    // Source Keeper rooms: the cheapest hunter that wins, and a miner of 3 WORK.
    if (kind.startsWith("hunter")) return KeeperPlan.least(Number(kind.split("_")[1]) || 4);
    if (kind.startsWith("lairMiner")) return 450;
    return kind === "worker" ? 200 : kind === "miner" ? 250 : kind === "upgrader" ? 300 : kind === "defender" ? 130 : 150;
  }

  // `tough` puts that many TOUGH parts in front, each with a MOVE of its
  // own behind them (60 energy the pair), paid out of `energy`.
  // `order` "split" puts half the weapons in front of the MOVE parts
  // and half behind (see split).
  // `heal` puts that many HEAL parts at the very back, each with a
  // MOVE added to the others (300 energy the pair), paid out of
  // `energy`: a fighter that mends itself when nothing is in reach.
  // Bodies already worked out, in the heap: the same body is asked for
  // many times a tick (every wish, every forecast), and it depends only
  // on what is asked. Each caller gets its own copy.
  private static made = new Map<string, BodyPartConstant[]>();
  static forget(): void {
    Bodies.made.clear();
  }
  static build(kind: BodyKind, energy: number, tough = 0, order?: "split", heal = 0): BodyPartConstant[] {
    const key = `${kind}|${energy}|${tough}|${order ?? ""}|${heal}`;
    let body = Bodies.made.get(key);
    if (!body) {
      body = Bodies.make(kind, energy, tough, order, heal);
      if (Bodies.made.size > 2000) Bodies.made.clear();
      Bodies.made.set(key, body);
    }
    return body.slice();
  }

  private static make(kind: BodyKind, energy: number, tough: number, order: "split" | undefined, heal: number): BodyPartConstant[] {
    if (heal > 0) {
      const inner = Bodies.build(kind, energy - heal * 300, tough, order);
      const fits = Math.min(heal, Math.floor((MAX_CREEP_SIZE - inner.length) / 2));
      if (inner.length === 0 || fits <= 0) return inner;
      const at = inner.lastIndexOf("move") + 1;
      return [...inner.slice(0, at), ...Bodies.repeat(["move"], fits), ...inner.slice(at), ...Bodies.repeat(["heal"], fits)];
    }
    if (order === "split") return Bodies.split(Bodies.build(kind, energy, tough));
    if (tough > 0) {
      const inner = Bodies.build(kind, energy - tough * 60);
      const fits = Math.min(tough, Math.floor((MAX_CREEP_SIZE - inner.length) / 2));
      if (inner.length === 0 || fits <= 0) return inner;
      return [...Bodies.repeat(["tough"], fits), ...Bodies.repeat(["move"], fits), ...inner];
    }
    if (energy < Bodies.minimumCost(kind)) return [];
    if (kind === "worker") return Bodies.worker(energy);
    if (kind === "mason") return Bodies.mason(energy);
    // The second hauler of a room whose links carry what the sources
    // dig: it only keeps the spawn, extensions and towers full.
    if (kind === "smallHauler") return Bodies.repeat(["carry", "carry", "move"], Math.min(Tuning.HAULER_SMALL_SETS, Math.floor(energy / 150)));
    // Source Keeper rooms (keepers/KeeperPlan.ts). A hunter's name ends
    // in the number of lairs it keeps clear; a lair miner's in the ticks
    // of each refill it stands clear of the keeper.
    if (kind.startsWith("hunter")) return KeeperPlan.hunter(energy, Number(kind.split("_")[1]) || 4)?.body ?? [];
    if (kind.startsWith("lairMiner")) return KeeperPlan.miner(energy, Number(kind.split("_")[1]) || 0);
    if (kind === "miner") return Bodies.miner(energy);
    if (kind === "linkMiner") return Bodies.linkMiner(energy);
    if (kind === "upgrader") return Bodies.upgrader(energy);
    if (kind === "defender") return Bodies.defender(energy);
    if (kind === "archer") return Bodies.archer(energy);
    if (kind === "guard") return Bodies.guard(energy);
    // Squad healer: one MOVE per HEAL (300 energy a set), up to 10 sets,
    // HEAL last (see the note on part order at defender()).
    if (kind === "medic") {
      const sets = Math.min(10, Math.floor(energy / 300));
      return [...Bodies.repeat(["move"], sets), ...Bodies.repeat(["heal"], sets)];
    }
    // Digs the mineral and carries the load home itself: sets of
    // 2 WORK, 1 CARRY and 2 MOVE (350 energy), up to 10 sets.
    // Carries between storage, terminal and factory, which stand side
    // by side: 2 CARRY per MOVE, up to 10 sets (1,000 capacity: the
    // ghodium one safe mode costs, carried in one go).
    if (kind === "keeper") return Bodies.repeat(["carry", "carry", "move"], Math.min(10, Math.floor(energy / 150)));
    // Walks rooms away, digs and carries home: sets of 3 WORK, 2 CARRY
    // and 5 MOVE (650 energy), so it keeps full speed off the roads.
    if (kind === "depositMiner") return Bodies.repeat(["work", "work", "work", "carry", "carry", "move", "move", "move", "move", "move"], Math.min(5, Math.floor(energy / 650)));
    // Power bank crews (power/PowerBankPlan.ts). A bank hits back with
    // half of what it takes, so the attacker carries only as much ATTACK
    // as its healer, made with the same energy, can heal away.
    if (kind === "bankHealer") {
      const heal = Math.min(25, Math.floor(energy / 300));
      return [...Bodies.repeat(["move"], heal), ...Bodies.repeat(["heal"], heal)];
    }
    if (kind === "bankAttacker") {
      const heal = Math.min(25, Math.floor(energy / 300));
      const attack = Math.min(25, Math.floor(energy / 130), Math.floor((heal * 12) / 15));
      return [...Bodies.repeat(["move"], attack), ...Bodies.repeat(["attack"], attack)];
    }
    if (kind === "bankHauler") return Bodies.repeat(["carry", "move"], Math.min(25, Math.floor(energy / 100)));
    if (kind === "mineralMiner") return Bodies.repeat(["work", "work", "carry", "move", "move"], Math.min(10, Math.floor(energy / 350)));
    if (kind === "remoteMiner") return Bodies.remoteMiner(energy);
    if (kind === "reservedMiner") return Bodies.reservedMiner(energy);
    if (kind === "reserver") return Bodies.reserver(energy);
    // One CLAIM claims a controller. A second MOVE when affordable, so it
    // crosses swamp and unpaved ground at full speed in its short life.
    if (kind === "claimer") return energy >= 700 ? ["claim", "move", "move"] : ["claim", "move"];
    if (kind === "scout") return ["move"];
    // Siege creeps: the biggest body of each kind, shaped for the boost
    // tier its name ends in, if any (siege/Arsenal.ts).
    // One CLAIM to block a besieged room's safe mode (siege/SafeModeBlock.ts).
    if (kind === "siegeBlock") {
      if (energy < 650) return [];
      const tough = Math.max(0, Math.min(5, Math.floor((energy - 650) / 60)));
      return [...Bodies.repeat(["tough"], tough), ...Bodies.repeat(["move"], tough + 1), "claim"];
    }
    // A raider: ranged attack with the MOVE to keep its speed, and one
    // HEAL for itself. Up to 10 RANGED_ATTACK.
    if (kind === "siegeRaid") {
      const sets = Math.min(10, Math.floor((energy - 300) / 200));
      return [...Bodies.repeat(["ranged_attack"], sets), ...Bodies.repeat(["move"], sets + 1), "heal"];
    }
    if (kind.startsWith("siegeBounce")) {
      const [tough, heal, move] = kind.split("_").slice(1).map(Number);
      const body = [...Array<BodyPartConstant>(tough || 0).fill("tough"), ...Array<BodyPartConstant>(Math.max(0, (move || 1) - 1)).fill("move"), ...Array<BodyPartConstant>(heal || 0).fill("heal"), "move" as BodyPartConstant];
      return Bodies.cost(body) <= energy ? body : [];
    }
    if (kind.startsWith("siege")) {
      const arsenal = Arsenal.of(energy, (Number(kind.slice(-1)) || 0) as 0 | 1 | 2 | 3);
      return Arsenal.parts_(kind.startsWith("siegeWrecker") ? arsenal.wrecker : kind.startsWith("siegeHealer") ? arsenal.healer : arsenal.ranged);
    }
    // RULE: the road hauler is as large as the room's other haulers,
    // less what its WORK and MOVE cost. (Seen live: at 2,300 capacity
    // the 150 taken off put it under the line for large haulers, so it
    // came out half size, 16 CARRY against 30, and four paved sources
    // 54 to 70 tiles off brought home 5 to 6 of the 10 a tick dug.)
    if (kind === "roadHauler") return ["work", ...Bodies.hauler(energy - 150, energy), "move"];
    return Bodies.hauler(energy);
  }

  // General labourer: equal WORK, CARRY and MOVE so it walks at full speed
  // on roads and plains. Up to 5 sets (1,000 energy).
  private static worker(energy: number): BodyPartConstant[] {
    const sets = Math.min(5, Math.floor(energy / 200));
    const body = Bodies.repeat(["work", "carry", "move"], sets);
    // Left-over energy buys one more CARRY and MOVE, so a 300-energy
    // pioneer carries twice as much per trip as a 200-energy one.
    if (sets < 5 && energy - sets * 200 >= 100) {
      body.splice(sets * 2, 0, "carry");
      body.push("move");
    }
    return body;
  }

  // Mends a rampart under fire: a labourer of up to 16 sets (3,200
  // energy), three times a builder's. The enemy takes the wall down by
  // thousands a tick and only a few tiles are out of its reach, so the
  // WORK has to stand on few creeps. Made only during a siege.
  private static mason(energy: number): BodyPartConstant[] {
    return Bodies.repeat(["work", "carry", "move"], Math.min(16, Math.floor(energy / 200)));
  }

  // Stands by the controller and upgrades from a container beside it, so
  // nearly all of its cost goes into WORK. One CARRY to hold energy, one
  // MOVE to get there, slowly: it walks once and then stays. Up to 15
  // WORK that way. With more energy a second CARRY and MOVE come along
  // and the body grows to UPGRADER_WORK_MAX: one creep then does what two
  // did, for the same energy and half the CPU, and walks no slower. The
  // limit of 15 a tick at controller level 8 is the Upgrade process's
  // business: it caps what this body may cost there.
  private static upgrader(energy: number): BodyPartConstant[] {
    const small = Math.min(15, Math.floor((energy - 100) / 100));
    const large = Math.min(Tuning.UPGRADER_WORK_MAX, Math.floor((energy - 200) / 100));
    if (large <= 15) return [...Bodies.repeat(["work"], small), "carry", "move"];
    return [...Bodies.repeat(["work"], large), "carry", "carry", "move", "move"];
  }

  // Sits on a container and digs. 5 WORK empties a source exactly as fast
  // as it refills; one more gives the margin set by MINING_OVERSHOOT. It
  // has no CARRY: what it digs falls into the container underneath. Extra
  // MOVE only once the WORK parts are paid for.
  private static miner(energy: number): BodyPartConstant[] {
    const most = Math.ceil(5 * Tuning.MINING_OVERSHOOT);
    const works = Math.min(most, Math.floor((energy - 50) / 100));
    const moves = energy >= works * 100 + 150 ? 3 : 1;
    return [...Bodies.repeat(["work"], works), ...Bodies.repeat(["move"], moves)];
  }

  // A miner beside a link: the same WORK parts, and two CARRY so that
  // what it digs can be handed to the link. What does not fit still
  // falls into the container underneath.
  private static linkMiner(energy: number): BodyPartConstant[] {
    const most = Math.ceil(5 * Tuning.MINING_OVERSHOOT);
    const works = Math.min(most, Math.floor((energy - 250) / 100));
    return [...Bodies.repeat(["work"], works), "carry", "carry", ...Bodies.repeat(["move"], 3)];
  }

  // Two CARRY per MOVE: full speed on roads, half speed loaded on plains,
  // which is the cheapest way to move energy. Up to 8 sets (800 capacity).
  //   capacity: what the room's spawn can spend, which decides the size
  //             class, when part of it is set aside for other parts
  private static hauler(energy: number, capacity = energy): BodyPartConstant[] {
    // From the spawn capacity of controller level 6 up to 16 sets: one
    // large hauler moves what two small ones did for the same energy and
    // half the CPU. Below that, 8 keeps several in a small room, so that
    // the spawn is not left waiting on a single creep.
    const most = capacity >= Tuning.HAULER_LARGE_FROM_CAPACITY ? 16 : 8;
    const sets = Math.min(most, Math.floor(energy / 150));
    return Bodies.repeat(["carry", "carry", "move"], sets);
  }

  // Remote miner: walks to a source in a neighbouring room and digs there
  // for the rest of its life, standing on a container it builds and mends
  // itself; the one CARRY is for that. A source nobody has reserved
  // refills 5 energy a tick, which 3 WORK covers with the usual margin.
  // Two MOVE as soon as they can be paid for, because the walk is long.
  // Miner for a source in a room the colony has reserved: such a source
  // holds twice as much, so it takes 5 WORK to dig it out, and one more
  // so nothing is lost while it walks or is replaced (the owner's limit
  // of 6). One CARRY for its container, MOVE for half speed off-road.
  private static reservedMiner(energy: number): BodyPartConstant[] {
    if (energy >= 800) return ["work", "work", "work", "work", "work", "work", "carry", "move", "move", "move"];
    if (energy >= 650) return ["work", "work", "work", "work", "work", "carry", "move", "move"];
    return Bodies.remoteMiner(energy);
  }

  // Reserver: CLAIM and MOVE in pairs. Each CLAIM adds one tick of
  // reservation per tick, and the reservation runs down by one a tick,
  // so two parts are the least that gets ahead.
  private static reserver(energy: number): BodyPartConstant[] {
    const pairs = Math.min(Tuning.RESERVER_CLAIMS_MAX, Math.floor(energy / 650));
    const body: BodyPartConstant[] = [];
    for (let i = 0; i < pairs; i++) body.push("claim");
    for (let i = 0; i < pairs; i++) body.push("move");
    return body;
  }

  private static remoteMiner(energy: number): BodyPartConstant[] {
    if (energy >= 450) return ["work", "work", "work", "carry", "move", "move"];
    if (energy >= 350) return ["work", "work", "carry", "move", "move"];
    if (energy >= 300) return ["work", "work", "carry", "move"];
    return ["work", "carry", "move"];
  }

  // PART ORDER OF FIGHTING BODIES. Damage destroys parts from the front,
  // and a destroyed part still weighs at every step (engine:
  // movement.js counts every part that is not MOVE, working or not). So
  // a hurt creep never gets lighter: with MOVE in front it loses speed
  // first and keeps every weapon to its last 100 hits; with weapons in
  // front it keeps its speed and loses its weapons. Played through
  // whole fights in the battle model (note 0144: 156 fights of 13
  // kinds on road, plain and swamp), MOVE in front and weapons behind
  // won 100 against 70 for weapons in front and 91 for the two
  // alternating, and dealt 31% more damage than weapons in front. So
  // every fighting body is: TOUGH, then MOVE, then weapons, with
  // RANGED_ATTACK behind ATTACK and HEAL last of all.

  // The same parts with the weapons on both sides of the MOVE parts:
  // TOUGH, half the weapons, all MOVE, the other half. A creep with
  // nobody to heal it then loses weapons and speed turn about, where
  // the usual order (MOVE in front) gives up all its speed first and
  // can be left standing out of reach. Measured in note 0146: better
  // for a close fighter without healing, worse for one with a healer.
  static split(body: BodyPartConstant[]): BodyPartConstant[] {
    const tough = body.filter((p) => p === TOUGH);
    const move = body.filter((p) => p === MOVE);
    const rest = body.filter((p) => p !== TOUGH && p !== MOVE);
    const front = Math.floor(rest.length / 2);
    return [...tough, ...rest.slice(0, front), ...move, ...rest.slice(front)];
  }

  // Close-combat guard: one MOVE per ATTACK so it keeps full speed, up to
  // 25 of each (3,250 energy), the whole body.
  private static defender(energy: number): BodyPartConstant[] {
    const sets = Math.min(25, Math.floor(energy / 130));
    return Bodies.repeat(["move", "attack"], sets);
  }

  // Ranged defender. One MOVE per RANGED_ATTACK (200 energy a set), up
  // to 25 sets (5,000 energy), so it keeps full speed off the roads:
  // against close fighters range is the play, and it must be able to
  // step back from them and still shoot. (Both stopped at 10 sets until
  // change 0186: a level 8 room then answered a boosted squad with
  // defenders a level 5 room makes, and none could out-damage its
  // healing.)
  private static archer(energy: number): BodyPartConstant[] {
    const sets = Math.min(25, Math.floor(energy / 200));
    return [...Bodies.repeat(["move"], sets), ...Bodies.repeat(["ranged_attack"], sets)];
  }

  // Outpost guard: mostly close combat, which does the most damage for
  // the energy, with some RANGED_ATTACK for enemies that keep their
  // distance. One MOVE per other part. Sets of 3 ATTACK, 1 RANGED_ATTACK
  // and 4 MOVE (590 energy), up to 6 sets.
  private static guard(energy: number): BodyPartConstant[] {
    const sets = Math.min(6, Math.floor(energy / 590));
    if (sets === 0) return Bodies.defender(energy);
    return [...Bodies.repeat(["move"], sets * 4), ...Bodies.repeat(["attack"], sets * 3), ...Bodies.repeat(["ranged_attack"], sets)];
  }

  // Parts of one type are grouped (all WORK, then CARRY, then MOVE) so that
  // damage, which removes parts from the front, costs MOVE last.
  private static repeat(set: BodyPartConstant[], times: number): BodyPartConstant[] {
    const body: BodyPartConstant[] = [];
    for (const part of set) for (let i = 0; i < times; i++) body.push(part);
    return body;
  }
}
