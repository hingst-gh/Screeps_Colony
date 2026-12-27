import { Intel } from "../world/Intel";

// The rooms the owner has named for a siege. The bot never adds one by
// itself, and never accepts a room of an ally or league member, however
// it is named. Every user of the list asks `refusal` again before it
// acts, because who owns a room and who is an ally both change.
export class SiegeTargets {
  static readonly GOALS: { [goal in SiegeGoal]: string } = {
    threat: "remove a threat: stops when the room's towers and spawns are gone",
    claim: "clear a room we mean to claim: stops when its working buildings are gone and the controller is free",
    outposts: "raid outposts: a pair of raiders hits the player's creeps in the rooms around; stops when none are left or it no longer pays",
    ally: "help an ally on a target they named: stops when the ally's aim is met or the ally calls it off",
  };

  static all(): SiegeMemory["targets"] {
    return Memory.siege?.targets ?? {};
  }

  static has(room: string): boolean {
    return Memory.siege?.targets[room] !== undefined;
  }

  // Who owns the room, as far as is known: seen now, else remembered.
  static ownerOf(room: string): string | undefined {
    const seen = Game.rooms[room];
    if (seen) return seen.controller?.owner?.username ?? seen.controller?.reservation?.username;
    const notes = Intel.of(room);
    return notes?.owner ?? notes?.reserver;
  }

  static friend(player: string | undefined): boolean {
    if (!player) return false;
    const record = Memory.players?.[player];
    return record?.ally === true || record?.league === true;
  }

  // Why this room may not be besieged; nothing when it may.
  static refusal(room: string): string | undefined {
    if (!/^[WE]\d+[NS]\d+$/.test(room)) return `"${room}" is not a room name.`;
    if (Game.rooms[room]?.controller?.my === true) return `${room} is our own room.`;
    const owner = SiegeTargets.ownerOf(room);
    if (SiegeTargets.friend(owner)) return `${room} belongs to ${owner}, an ally. Allies and league members are never besieged.`;
    return undefined;
  }

  // The owner's word. Returns what to tell them.
  // `start`: for a joint siege, the game tick agreed with the ally. The
  // squad is made in time and walks in at that tick, not before.
  static add(room: string, goal: SiegeGoal = "threat", ally?: string, start?: number): string {
    if (!(goal in SiegeTargets.GOALS)) return `Unknown goal "${goal}". Goals: ${Object.keys(SiegeTargets.GOALS).join(", ")}.`;
    const no = SiegeTargets.refusal(room);
    if (no) return `Refused. ${no}`;
    if (goal === "ally" && !SiegeTargets.friend(ally)) return `Refused. Goal "ally" needs the name of an ally or league member as third argument${ally ? `; ${ally} is neither` : ""}.`;
    if (start !== undefined && (!Number.isFinite(start) || start <= Game.time)) return `Refused. The start tick ${start} is not in the future; it is tick ${Game.time} now.`;
    const memory = (Memory.siege ??= { targets: {} });
    memory.targets[room] = { goal, at: Game.time, ...(goal === "ally" ? { ally } : {}), ...(start !== undefined ? { start: Math.floor(start) } : {}) };
    // Named again: a siege that rested because its squads never arrived
    // (SiegeProcess, "unmet") or its budget was spent looks again at
    // once, with a new budget.
    const resting = memory.ops?.[room];
    if (resting?.state === "wait" && (resting.unmet || /resting until called again/.test(resting.why))) {
      delete resting.unmet;
      delete resting.budget;
      resting.spent = 0;
      resting.retry = Game.time;
    }
    const owner = SiegeTargets.ownerOf(room);
    return [
      `${room} is on the siege list. Goal: ${SiegeTargets.GOALS[goal]}.`,
      owner ? `Owner as known: ${owner}.` : "Its owner has not been seen yet; it is checked again before anything is sent.",
      ...(start !== undefined ? [`Start agreed for tick ${Math.floor(start)}, ${Math.floor(start) - Game.time} ticks from now: the squad is made in time and waits next door until then.`] : []),
      `The bot now scouts it, and sends a squad only if the numbers work and the home room has energy to spare. explain("Siege") shows where it stands, siegeplan("${room}") what it would take. unsiege("${room}") calls it off.`,
    ].join("\n");
  }

  static remove(room: string): string {
    if (!SiegeTargets.has(room)) return `${room} was not on the siege list.`;
    delete Memory.siege!.targets[room];
    if (Object.keys(Memory.siege!.targets).length === 0) delete Memory.siege;
    return `${room} is off the siege list.`;
  }

  static describe(): string {
    const lines = Object.entries(SiegeTargets.all()).map(([room, t]) => {
      const no = SiegeTargets.refusal(room);
      return `  ${room}: ${t.goal}${t.ally ? ` with ${t.ally}` : ""}${t.start ? `, starting at tick ${t.start}` : ""}, named at tick ${t.at}${no ? `. ON HOLD: ${no}` : ""}`;
    });
    return lines.length > 0 ? ["Siege list (named by you):", ...lines].join("\n") : 'Siege list: empty. besiege("W1N1", "threat") names a room; goals are threat, claim, outposts, ally.';
  }
}
