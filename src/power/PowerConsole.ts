import { OperatorNote, OperatorPlan, POWER_RULES, PowerName, Pwr, UPGRADE_ORDER } from "./OperatorPlan";

// The owner's console commands for power creeps. Creating a power creep
// and choosing its powers spends account power levels, and a choice can
// only be taken back by deleting the whole creep, which takes a day. So
// the bot works out the next step and the owner types it.
export class PowerConsole {
  static notes(): OperatorNote[] {
    return Object.values(Game.powerCreeps ?? {})
      .map((pc) => {
        const powers: { [power: number]: number } = {};
        for (const [id, p] of Object.entries(pc.powers ?? {})) powers[Number(id)] = p.level;
        return { name: pc.name, level: pc.level, powers, home: Memory.operators?.[pc.name]?.home };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Our rooms with a power spawn.
  static rooms(): string[] {
    return Object.values(Game.rooms)
      .filter((room) => room.controller?.my && room.find(FIND_STRUCTURES).some((s) => s.structureType === "powerSpawn"))
      .map((room) => room.name)
      .sort();
  }

  private static nameOf(power: number): string {
    return (Object.keys(Pwr) as PowerName[]).find((name) => Pwr[name] === power) ?? `power ${power}`;
  }

  // power(): where the account stands and what the next step is.
  static report(): string[] {
    const gpl = Game.gpl ?? { level: 0, progress: 0, progressTotal: 0 };
    const ops = PowerConsole.notes();
    const rooms = PowerConsole.rooms();
    const open = Memory.powerRooms ?? [];
    const free = OperatorPlan.unspent(gpl.level, ops);
    const lines = [`Account power level ${gpl.level} (${gpl.progress} of ${gpl.progressTotal} power toward the next). Levels not yet spent: ${Math.max(0, free)}.`];
    if (ops.length === 0) lines.push("No power creeps yet.");
    for (const op of ops) {
      const pc = Game.powerCreeps[op.name];
      const powers = Object.entries(op.powers)
        .map(([id, level]) => `${PowerConsole.nameOf(Number(id))} ${level}`)
        .join(", ");
      const where = pc.ticksToLive === undefined ? "not in the world" : `in ${pc.room?.name ?? "?"}, ${pc.ticksToLive} ticks to live`;
      lines.push(`  ${op.name}: level ${op.level}, home ${op.home ?? "none yet"}, ${where}. Powers: ${powers || "none"}.`);
    }
    lines.push(rooms.length > 0 ? `Rooms with a power spawn: ${rooms.map((r) => `${r} (${open.includes(r) ? "open to operators" : `closed: powerRoom("${r}") opens it`})`).join(", ")}.` : "No room of ours has a power spawn yet (controller level 8). A power creep can be created before that, but it cannot enter the world.");
    // Power in hand and banks being worked, room by room.
    for (const [name, colony] of Object.entries(Memory.colonies ?? {}).sort((a, b) => a[0].localeCompare(b[0]))) {
      const room = Game.rooms[name];
      if (!room?.controller?.my) continue;
      const stock = (room.storage?.store["power"] ?? 0) + (room.terminal?.store["power"] ?? 0);
      const job = colony.bank && colony.bank.phase !== "over" ? colony.bank : undefined;
      if (stock > 0 || job) lines.push(`  ${name}: ${stock} power in store${job ? `; ${job.phase === "break" ? "breaking" : "carrying home"} a bank of ${job.power} in ${job.room}` : ""}.`);
    }
    // A factory waiting for the owner's word.
    for (const op of ops) {
      const level = op.powers[Pwr.OPERATE_FACTORY] ?? 0;
      const factory = op.home ? (Game.rooms[op.home]?.find(FIND_STRUCTURES).find((s) => s.structureType === "factory") as StructureFactory | undefined) : undefined;
      if (level > 0 && factory && !factory.level && !(Memory.powerFactories ?? []).includes(op.home as string)) {
        lines.push(`  ${op.name} can give the factory in ${op.home} level ${level}. A factory keeps its level for good. powerFactory("${op.home}") allows it.`);
      }
    }
    const advice = OperatorPlan.advice(gpl.level, ops, rooms);
    if (advice.act === "none") lines.push(`Next step: none. ${advice.why}.`);
    else {
      lines.push(advice.act === "create" ? `Next step: create ${advice.name}, because ${advice.why}.` : `Next step: give ${advice.name} ${advice.power}, because it ${advice.why}.`);
      lines.push(`  To do it, type: ${advice.command}`);
      lines.push("  This spends one account power level. It can only be taken back by deleting the whole power creep, which takes 24 hours.");
    }
    return lines;
  }

  // powerDo("create NAME") or powerDo("upgrade NAME POWER"): the one
  // place where account power levels are spent.
  static carry(command: unknown): string {
    const match = typeof command === "string" ? /^(create|upgrade) (\w+)(?: (\w+))?( force)?$/.exec(command.trim()) : null;
    if (!match) return 'Type powerDo("create NAME") or powerDo("upgrade NAME POWER"). power() shows the step the bot suggests.';
    const [, act, name, powerName, force] = match;
    const gpl = Game.gpl?.level ?? 0;
    const ops = PowerConsole.notes();
    if (OperatorPlan.unspent(gpl, ops) <= 0) return `Nothing done: no account power level is free (level ${gpl}, all spent).`;
    const advice = OperatorPlan.advice(gpl, ops, PowerConsole.rooms());
    const suggested = advice.command === `powerDo("${String(command).trim()}")` ? "" : ` (The bot's own suggestion was: ${advice.command ?? "nothing"}.)`;
    if (act === "create") {
      if (powerName) return 'Nothing done: creating takes only a name, powerDo("create NAME").';
      if (Game.powerCreeps?.[name]) return `Nothing done: a power creep called ${name} exists already.`;
      const result = PowerCreep.create(name, "operator" as PowerClassConstant);
      return result === OK ? `Created the operator ${name}. It appears from the next tick. Open a room for it with powerRoom("ROOM"), then run power() for its first power.${suggested}` : `The game refused to create ${name} (code ${result}).`;
    }
    const pc = Game.powerCreeps?.[name];
    if (!pc) return `Nothing done: there is no power creep called ${name}.`;
    const power = Pwr[powerName as PowerName];
    if (power === undefined) return `Nothing done: ${powerName ?? "no power"} is not a power. The powers: ${Object.keys(Pwr).join(", ")}.`;
    const has = pc.powers?.[power]?.level ?? 0;
    if (has >= 5) return `Nothing done: ${name} has ${powerName} at its highest level already.`;
    const needs = POWER_RULES[power].level[has];
    if (pc.level < needs) return `Nothing done: level ${has + 1} of ${powerName} needs a creep of level ${needs}, and ${name} is level ${pc.level}.`;
    // A factory takes only the power level it was first given. Raising
    // OPERATE_FACTORY would leave a factory this operator runs without one.
    if (power === Pwr.OPERATE_FACTORY && has > 0 && !force) {
      const runs = Object.values(Game.rooms).find((room) => room.controller?.my && room.find(FIND_STRUCTURES).some((s) => s.structureType === "factory" && (s as StructureFactory).level === has));
      if (runs) return `Nothing done: the factory in ${runs.name} has level ${has} for good, and only OPERATE_FACTORY at level ${has} can run it. If you mean it, type powerDo("upgrade ${name} OPERATE_FACTORY force").`;
    }
    const level = pc.level;
    const result = pc.upgrade(power as PowerConstant);
    return result === OK ? `${name} now has ${powerName} at level ${has + 1} and is level ${level + 1}.${suggested}` : `The game refused the upgrade (code ${result}).`;
  }

  // powerRoom("ROOM"): let operators switch power on there.
  static open(room: unknown): string {
    if (typeof room !== "string" || !Game.rooms[room]?.controller?.my) return 'Type powerRoom("ROOM") with a room of ours.';
    const list = (Memory.powerRooms ??= []);
    if (!list.includes(room)) list.push(room);
    return `Operators may now work in ${room}. The first one there switches power on at the controller. That cannot be switched off again, and it lets other players' power creeps use powers in the room too. unpowerRoom("${room}") keeps our operators out again, but does not switch power off.`;
  }

  // powerFactory("ROOM"): let an operator give that room's factory a level.
  static factory(room: unknown): string {
    if (typeof room !== "string" || !Game.rooms[room]?.controller?.my) return 'Type powerFactory("ROOM") with a room of ours.';
    const list = (Memory.powerFactories ??= []);
    if (!list.includes(room)) list.push(room);
    return `An operator with OPERATE_FACTORY may now give the factory in ${room} its level, once the room holds what a leveled good is made from. The factory keeps that level for good: it can then make the goods of that level and the plain ones, and no other level. unpowerFactory("${room}") takes the permission back, but not a level already given.`;
  }

  static close(room: unknown): string {
    Memory.powerRooms = (Memory.powerRooms ?? []).filter((r) => r !== room);
    return `Rooms open to operators: ${Memory.powerRooms.join(", ") || "none"}.`;
  }

  // The order of powers, for the guide and for powerOrder().
  static order(): string[] {
    return UPGRADE_ORDER.map(([power, why], i) => `${i + 1}. ${power}: ${why}.`);
  }

  static install(): void {
    const g = global as unknown as Record<string, unknown>;
    const show = (text: string): string => {
      console.log(text);
      return text;
    };
    g.power = () => show(PowerConsole.report().join("\n"));
    g.powerDo = (command: unknown) => show(PowerConsole.carry(command));
    g.powerRoom = (room: unknown) => show(PowerConsole.open(room));
    g.unpowerRoom = (room: unknown) => show(PowerConsole.close(room));
    g.powerOrder = () => show(PowerConsole.order().join("\n"));
    g.powerFactory = (room: unknown) => show(PowerConsole.factory(room));
    g.unpowerFactory = (room: unknown) => {
      Memory.powerFactories = (Memory.powerFactories ?? []).filter((r) => r !== room);
      return show(`Factories an operator may give a level: ${Memory.powerFactories.join(", ") || "none"}.`);
    };
  }
}
