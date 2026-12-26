import { TradeProcess } from "../processes/colony/TradeProcess";
import { Tuning } from "../config/Tuning";
import { CpuAccount } from "./CpuAccount";
import { Pixels } from "./Pixels";
import { Mover } from "../movement/Mover";
import { SpawnReport } from "../colony/SpawnReport";
import { Conduct } from "../conduct/Conduct";
import { LeagueMask } from "../conduct/LeagueMask";
import { Stages } from "../config/Stages";
import { NukeAdvice } from "../siege/NukeAdvice";
import { SiegeReport } from "../siege/SiegeReport";
import { SiegeTargets } from "../siege/SiegeTargets";
import type { Kernel } from "./Kernel";
import { Logger } from "./Logger";
import { ProcessRecord } from "./ProcessRecord";

// The owner's window into the bot. These functions turn the process table
// into text for the game console:
//
//   tree()               everything that is running
//   tree("W24S27")       one branch
//   explain("Mining B")  what one process is doing and why
//   log.level("debug", "Hauling")   more detail from one kind of process
export class Explain {
  static tree(kernel: Kernel, filter?: string): string {
    const table = kernel.table;
    let roots: ProcessRecord[];
    if (filter) {
      const wanted = filter.toLowerCase();
      roots = table.all().filter((r) => r.label.toLowerCase().includes(wanted));
      // Show each match once: drop matches that sit under another match.
      roots = roots.filter((r) => !roots.some((other) => other !== r && Explain.isAncestor(kernel, other, r)));
      if (roots.length === 0) return `No process label contains "${filter}".`;
    } else {
      roots = table.all().filter((r) => r.parent === null);
    }

    const lines: string[] = [];
    const visit = (record: ProcessRecord, prefix: string, branch: string, childPrefix: string): void => {
      lines.push(prefix + branch + Explain.line(kernel, record));
      const children = table.children(record.pid);
      children.forEach((child, i) => {
        const last = i === children.length - 1;
        visit(child, childPrefix, last ? "└─ " : "├─ ", childPrefix + (last ? "   " : "│  "));
      });
    };
    for (const root of roots) visit(root, "", "", "");

    const t = kernel.lastTick;
    lines.push(
      `Last tick ${t.tick}: ran ${t.ran}, skipped ${t.skipped}, crashed ${t.crashed}, ` +
        `cpu ${t.cpu.toFixed(1)}/${Game.cpu.limit}, bucket ${Game.cpu.bucket}`,
    );
    return lines.join("\n");
  }

  static explain(kernel: Kernel, target: string | number): string {
    const table = kernel.table;
    const record = typeof target === "number" ? table.get(target) : table.findByLabel(target);
    if (!record) {
      const wanted = String(target).toLowerCase();
      const close = table
        .all()
        .filter((r) => r.label.toLowerCase().includes(wanted))
        .map((r) => `"${r.label}"`);
      return close.length > 0
        ? `Nothing is called "${target}". Did you mean: ${close.join(", ")}?`
        : `Nothing is called "${target}". Run tree() to see every name.`;
    }

    const lines: string[] = [];
    const parent = record.parent === null ? undefined : table.get(record.parent);
    lines.push(`${record.label}  (pid ${record.pid}, type ${record.type}, priority ${record.priority})`);
    lines.push(`  Started by: ${parent ? parent.label : "the kernel"}`);
    lines.push(`  Last ran: tick ${record.lastRun} (${Game.time - record.lastRun} ticks ago)`);
    if (record.sleepUntil > Game.time) {
      lines.push(`  Sleeping until tick ${record.sleepUntil} (${record.sleepUntil - Game.time} more ticks)`);
    }
    if (record.skipped > 0) lines.push(`  Skipped ${record.skipped} times in a row because CPU was short`);
    if (record.crashes > 0) lines.push(`  Crashed ${record.crashes} times in a row`);
    lines.push(`  Average CPU: ${kernel.profiler.average(record.pid).toFixed(2)}`);

    const instance = kernel.instance(record.pid);
    if (instance) {
      lines.push("  What it is doing:");
      for (const line of instance.explain()) lines.push(`    ${line}`);
      const decisions = instance.decisions();
      if (decisions.length > 0) {
        lines.push("  Recent decisions:");
        for (const decision of decisions) lines.push(`    ${decision}`);
      }
    }
    return lines.join("\n");
  }

  // Puts the commands on the game console. Each prints its text and also
  // returns it, so the web API can read the answer.
  static install(kernel: Kernel): void {
    const g = global as unknown as Record<string, unknown>;
    const show = (text: string): string => {
      console.log(text);
      return text;
    };
    g.tree = (filter?: string) => show(Explain.tree(kernel, filter));
    g.explain = (target: string | number) => show(Explain.explain(kernel, target));
    g.why = (creepName: string) => show(Explain.why(creepName));
    g.players = () => show(Conduct.describe().join("\n"));
    g.forgive = (name: string) =>
      show(Conduct.forgive(name) ? `${name} is treated as neutral again.` : `No record of a player called "${name}".`);
    g.ally = (name: string) => {
      Conduct.ally(name);
      return show(`${name} is now treated as cooperative. A hostile act by them ends that at once.`);
    };
    g.sworn = (name: string) => {
      Conduct.sworn(name);
      return show(`${name} is now a declared enemy: the war footing against them does not fade. unsworn("${name}") ends that.`);
    };
    g.unsworn = (name: string) => show(Conduct.unsworn(name) ? `${name} is no longer a declared enemy.` : `${name} was not a declared enemy.`);
    g.league = (name: string) => {
      Conduct.league(name);
      return show(`${name} is now a league member: free passage, room agreements, and a stray shot is not held against them. unally("${name}") ends it.`);
    };
    g.nogo = (room: string) => {
      const list = (Memory.nogo ??= []);
      if (!list.includes(room)) list.push(room);
      Memory.agreed = (Memory.agreed ?? []).filter((r) => r !== room);
      return show(`No-go rooms (never claimed or harvested): ${list.join(", ")}.`);
    };
    // Rooms masked for a league member: notes kept, no crews sent.
    g.masked = () => {
      const allies = Conduct.leaguers();
      const rows: string[] = [];
      for (const [room, intel] of Object.entries(Memory.intel ?? {})) {
        if ((Memory.agreed ?? []).includes(room)) continue;
        const mask = LeagueMask.check(intel, allies, Game.time);
        const open = (Memory.shared ?? []).includes(room) ? " Shared with the league: we mine there too, except a source their digger stands at." : "";
        if (mask) rows.push(`${room}: ${mask.why}${mask.until !== undefined ? `; lifts at tick ${mask.until} if they are not seen again` : ""}. ${intel.sources.length} sources, seen ${Game.time - intel.at} ticks ago.${open}`);
      }
      return show(rows.length > 0 ? `Rooms masked for the league (not mined by us, notes kept):\n${rows.sort().join("\n")}` : "No room is masked for a league member.");
    };
    // Rooms outside the agreed ones that the league mines with us.
    g.share = (room: string) => {
      const list = (Memory.shared ??= []);
      if (!list.includes(room)) list.push(room);
      return show(`Rooms shared with the league (mined by us too, except a source their digger stands at): ${list.join(", ")}.`);
    };
    g.unshare = (room: string) => {
      Memory.shared = (Memory.shared ?? []).filter((r) => r !== room);
      return show(`Rooms shared with the league: ${Memory.shared.join(", ") || "none"}.`);
    };
    g.unnogo = (room: string) => {
      Memory.nogo = (Memory.nogo ?? []).filter((r) => r !== room);
      return show(`No-go rooms: ${Memory.nogo.join(", ") || "none"}.`);
    };
    g.rooms = () => {
      const wanted = Object.entries(Memory.wanted ?? {}).map(([room, w]) => `  ${room} (tick ${w.at}): ${w.why}`);
      return show([`Agreed, may claim: ${(Memory.agreed ?? []).join(", ") || "none"}.`, `No-go: ${(Memory.nogo ?? []).join(", ") || "none"}.`, wanted.length > 0 ? "Ask first; the bot would like:" : "Ask first: nothing wanted right now.", ...wanted].join("\n"));
    };
    g.agree = (room: string) => {
      const list = (Memory.agreed ??= []);
      if (!list.includes(room)) list.push(room);
      Memory.nogo = (Memory.nogo ?? []).filter((r) => r !== room);
      if (Memory.wanted) delete Memory.wanted[room];
      return show(`Rooms agreed with our allies for us to claim: ${list.join(", ")}. While you have allies, the bot claims no other room.`);
    };
    // The guard squad for a room we use, set by hand. Either numbers:
    // squad("ROOM", guards, ranged, healers, fighters), each creep as
    // large as the home room makes it. Or a list that also gives the
    // bodies: squad("ROOM", { guard: [2, 3, 4], healer: 1 }) is two
    // guards of 3 sets with 4 TOUGH in front, and one full-size healer.
    // A fourth number gives guards and close fighters HEAL parts of
    // their own at the back (at most 3), and the word "split" puts
    // half their weapons in front of the MOVE parts:
    // squad("ROOM", { fighter: [2, 6, 2, 1, "split"] }).
    // squad("ROOM") alone takes the setting off again, and the bot
    // chooses the cheapest squad that wins by itself.
    g.squad = (room: string, guards?: number | Record<string, number | Array<number | string>>, ranged?: number, healers?: number, fighters?: number) => {
      const all = (Memory.squads ??= {});
      const whole = (n: number | undefined, most = 6): number => Math.max(0, Math.min(most, Math.floor(Number(n) || 0)));
      const say = (r: string): string => {
        const m = all[r];
        const one = (kind: string, name: string): string => {
          const f = m.forms?.[kind];
          return `${(m as Record<string, number | undefined>)[kind] ?? 0} ${name}${f ? ` (${f.sets} sets${f.tough ? `, ${f.tough} TOUGH` : ""}${f.heal ? `, ${f.heal} HEAL of its own` : ""}${f.order ? ", weapons on both sides of MOVE" : ""})` : ""}`;
        };
        return `${one("guard", "guards")}, ${one("archer", "ranged guards")}, ${one("medic", "healers")}, ${one("defender", "close fighters")}`;
      };
      if (!room) return show(`Squads set by hand: ${Object.keys(all).map((r) => `${r}: ${say(r)}`).join("; ") || "none"}. squad("ROOM", guards, ranged, healers, fighters) sets one; squad("ROOM", { guard: [2, 3, 4], healer: 1 }) also sets bodies as [how many, sets, TOUGH]; squad("ROOM") takes it off.`);
      if (guards === undefined && ranged === undefined && healers === undefined && fighters === undefined) {
        delete all[room];
        return show(`${room}: no squad set by hand. The bot chooses the cheapest squad that wins in its battle model; explain("Guard HOME") shows it.`);
      }
      if (typeof guards === "object") {
        const kinds: Record<string, string> = { guard: "guard", guards: "guard", ranged: "archer", archer: "archer", healer: "medic", healers: "medic", medic: "medic", fighter: "defender", fighters: "defender", defender: "defender" };
        const entry: NonNullable<Memory["squads"]>[string] = {};
        const unknown: string[] = [];
        for (const [word, value] of Object.entries(guards)) {
          const kind = kinds[word] as "guard" | "archer" | "medic" | "defender" | undefined;
          if (!kind) {
            unknown.push(word);
            continue;
          }
          const list = Array.isArray(value) ? value : [value];
          const [count, sets, tough, heal] = list.filter((v): v is number => typeof v === "number");
          // HEAL of their own and the split order are for the kinds that fight in close combat.
          const close = kind === "guard" || kind === "defender";
          const split = close && list.some((v) => v === "split");
          entry[kind] = whole(count);
          if (sets !== undefined || tough !== undefined || split) {
            (entry.forms ??= {})[kind] = { sets: sets === undefined ? 50 : Math.max(1, whole(sets, 50)), tough: whole(tough, 24), ...(close && whole(heal, 3) > 0 ? { heal: whole(heal, 3) } : {}), ...(split ? { order: "split" as const } : {}) };
          }
        }
        if (unknown.length > 0) return show(`Not understood: ${unknown.join(", ")}. Use guard, ranged, healer and fighter, each a number or [how many, sets, TOUGH, HEAL, "split"].`);
        all[room] = entry;
      } else {
        all[room] = { guard: whole(guards), archer: whole(ranged), medic: whole(healers), defender: whole(fighters) };
      }
      return show(`${room}: when enemies we may fight hold it, ${say(room)} go, whatever they cost. Bodies without sizes are as large as the home room's spawn allows; sizes are cut to what it can make. A set is 3 ATTACK, 1 RANGED_ATTACK, 4 MOVE for a guard; 1 RANGED_ATTACK, 1 MOVE for a ranged guard; 1 HEAL, 1 MOVE for a healer; 1 ATTACK, 1 MOVE for a close fighter. A fourth number gives guards and close fighters HEAL parts of their own at the back (300 energy each, at most 3), and "split" puts half their weapons in front of MOVE: { fighter: [2, 6, 2, 1, "split"] }. explain("Guard HOME") shows how the battle model expects the squad to do. squad("${room}") takes the setting off.`);
    };
    g.designate = (room: string) => {
      const list = (Memory.designated ??= []);
      if (typeof room === "string" && !list.includes(room)) list.push(room);
      return show(`Rooms you have named for the bot to claim: ${list.join(", ") || "none"}. One slot is kept for each that is not ours yet, and such a room is claimed as soon as it can be, whatever its score. undesignate("ROOM") takes one off.`);
    };
    g.undesignate = (room: string) => {
      Memory.designated = (Memory.designated ?? []).filter((r) => r !== room);
      return show(`Rooms you have named for the bot to claim: ${Memory.designated.join(", ") || "none"}.`);
    };
    g.keepRooms = (n?: number) => {
      if (typeof n === "number" && n >= 0) Memory.keepRooms = Math.floor(n);
      const kept = Memory.keepRooms ?? Tuning.EXPAND_ROOMS_KEPT;
      return show(`The bot leaves ${kept} of the account's ${Game.gcl?.level ?? 1} rooms unclaimed for you to place. keepRooms(0) lets it claim them all; a claim under way is dropped when the number is raised.`);
    };
    g.disagree = (room: string) => {
      Memory.agreed = (Memory.agreed ?? []).filter((r) => r !== room);
      return show(`Rooms agreed with our allies: ${Memory.agreed.join(", ") || "none"}.`);
    };
    g.unally = (name: string) =>
      show(Conduct.unally(name) ? `${name} is neutral again.` : `${name} was not cooperative.`);
    g.stages = () => show(Explain.stages());
    // Siege planning (src/siege/). These only read and list; nothing is sent.
    g.besiege = (room: string, goal?: SiegeGoal, ally?: string, start?: number) => show(SiegeTargets.add(room, goal, ally, start));
    g.unsiege = (room: string) => show(SiegeTargets.remove(room));
    g.sieges = () => show(SiegeTargets.describe());
    g.siegeplan = (room: string, energy?: number, tier?: 0 | 1 | 2 | 3) => show(SiegeReport.forRoom(room, energy, tier));
    g.nuke = (room: string, word?: string) => show(NukeAdvice.command(room, word));
    g.pixels = () => show(Pixels.describe());
    g.market = (word?: string, value?: number) => show(TradeProcess.command(word, value));
    // How creeps walk (src/movement/). walking() shows the account;
    // walking("stock") falls back to the game's own moveTo, walking("new") undoes that.
    g.walking = (mode?: "stock" | "new") => {
      if (mode === "stock") Memory.walk = "stock";
      else if (mode === "new") delete Memory.walk;
      if (mode) Mover.recount();
      return show(Mover.describe());
    };
    // Where the CPU goes, per colony and per kind of creep, and how many more colonies fit.
    g.cpu = () => show(CpuAccount.describe(Object.keys(Memory.colonies ?? {}).length));
    g.usage = (room?: string) => show((room ? SpawnReport.lines(room) : SpawnReport.all()).join("\n"));
    g.log = {
      level: (level: LogLevel, tag?: string) => {
        Logger.setLevel(level, tag);
        return show(tag ? `Log level for "${tag}" is now ${level}` : `Default log level is now ${level}`);
      },
    };
  }

  // What a creep is doing, who told it to and why.
  static why(creepName: string): string {
    const creep = Game.creeps[creepName];
    if (!creep) return `No living creep is called "${creepName}".`;
    const memory = creep.memory;
    const lines = [
      `${creepName}: ${memory.role ?? "no role"} of colony ${memory.colony ?? "none"}, in ${creep.room.name}, ` +
        `${creep.ticksToLive ?? "?"} ticks to live, carrying ${creep.store.getUsedCapacity()} of ${creep.store.getCapacity()}.`,
    ];
    const task = memory.task;
    if (task) {
      lines.push(`  Task: ${task.t} (target ${task.id})`);
      lines.push(`  Given by: ${task.by ?? "unknown"}`);
      lines.push(`  Because: ${task.why ?? "no reason recorded"}`);
    } else {
      lines.push("  No task right now. Its process gives it one on its next run, if there is work.");
    }
    return lines.join("\n");
  }

  // Every colony's stage and what that stage is working toward.
  static stages(): string {
    const colonies = Memory.colonies ?? {};
    const names = Object.keys(colonies).sort();
    if (names.length === 0) return "No colonies yet.";
    return names
      .map((name) => {
        const colony = colonies[name];
        const info = Stages.INFO[colony.stage];
        return `${name}: stage ${colony.stage} ${info.name} since tick ${colony.stageSince}. ${info.aims}`;
      })
      .join("\n");
  }

  private static line(kernel: Kernel, record: ProcessRecord): string {
    const parts: string[] = [record.label];
    if (record.crashes > 0) parts.push(`CRASHED x${record.crashes}`);
    if (record.skipped > 0) parts.push(`WAITING for CPU x${record.skipped}`);
    if (record.sleepUntil > Game.time) parts.push(`sleeping ${record.sleepUntil - Game.time}`);
    parts.push(`cpu ${kernel.profiler.average(record.pid).toFixed(1)}`);
    const status = kernel.instance(record.pid)?.status();
    if (status) parts.push(status);
    return parts.join("   ");
  }

  private static isAncestor(kernel: Kernel, ancestor: ProcessRecord, record: ProcessRecord): boolean {
    let current = record.parent;
    while (current !== null) {
      if (current === ancestor.pid) return true;
      current = kernel.table.get(current)?.parent ?? null;
    }
    return false;
  }
}
