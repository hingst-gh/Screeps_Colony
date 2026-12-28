import { Tuning } from "../config/Tuning";

type Kind = "room" | "role" | "part" | "type" | "step";

// Where the CPU goes: per colony, per kind of creep, and for the few
// parts of a tick that belong to no one (reading Memory, walking).
//
// The kernel and the creep runner report what each piece cost. At the
// end of a tick the sums are folded into moving averages per tick, so a
// process that runs every tenth tick shows a tenth of its cost. All of it
// lives in the heap and is relearned after a reset.
//
// It answers the question a growing empire has to ask before every new
// room: what does a room cost, and how many more fit under the limit?
export class CpuAccount {
  private static now = new Map<string, number>();
  private static average = new Map<string, number>();
  private static heads = new Map<string, number>(); // creeps per role, last tick
  private static total = 0; // moving average of the whole tick
  private static ticks = 0;

  static forget(): void {
    CpuAccount.now.clear();
    CpuAccount.average.clear();
    CpuAccount.heads.clear();
    CpuAccount.total = 0;
    CpuAccount.ticks = 0;
  }

  static add(kind: Kind, key: string, cost: number): void {
    const id = `${kind}:${key}`;
    CpuAccount.now.set(id, (CpuAccount.now.get(id) ?? 0) + cost);
  }

  // Times the steps of one process: call the returned function at the
  // end of each step with its name. Booked as "step", shown by cpu().
  // For finding which part of a costly process to make cheaper.
  static laps(process: string): (step: string) => void {
    let last = Game.cpu.getUsed();
    return (step: string): void => {
      const now = Game.cpu.getUsed();
      CpuAccount.add("step", `${process}: ${step}`, now - last);
      last = now;
    };
  }

  static head(role: string): void {
    CpuAccount.heads.set(role, (CpuAccount.heads.get(role) ?? 0) + 1);
  }

  // Close the tick: fold what was reported into the averages.
  //   used: the whole tick's CPU
  static endTick(used: number): void {
    CpuAccount.ticks++;
    // Early on a plain average, so the first ticks after a reset (which
    // cost far more than usual) do not stand for long.
    const alpha = Math.max(Tuning.CPU_ACCOUNT_ALPHA, 1 / CpuAccount.ticks);
    const keys = new Set([...CpuAccount.now.keys(), ...CpuAccount.average.keys()]);
    for (const id of keys) {
      const before = CpuAccount.average.get(id) ?? 0;
      const after = before + alpha * ((CpuAccount.now.get(id) ?? 0) - before);
      if (after < 0.0005 && !CpuAccount.now.has(id)) CpuAccount.average.delete(id);
      else CpuAccount.average.set(id, after);
    }
    CpuAccount.total += alpha * (used - CpuAccount.total);
    CpuAccount.now.clear();
    CpuAccount.lastHeads = CpuAccount.heads;
    CpuAccount.heads = new Map();
  }
  private static lastHeads = new Map<string, number>();

  static of(kind: Kind, key: string): number {
    return CpuAccount.average.get(`${kind}:${key}`) ?? 0;
  }

  // Average CPU of a whole tick.
  static perTick(): number {
    return CpuAccount.total;
  }

  // How many more colonies like the present ones fit under the CPU
  // limit, keeping the given share of it free. Nothing until there is
  // something to go by.
  static roomFor(colonies: number, keepFree = Tuning.CPU_KEEP_FREE): number | undefined {
    if (colonies <= 0 || CpuAccount.ticks < Tuning.CPU_ACCOUNT_SETTLE_TICKS || CpuAccount.total <= 0) return undefined;
    const fixed = CpuAccount.of("part", "reading Memory") + CpuAccount.of("room", "empire");
    const each = Math.max(0.1, (CpuAccount.total - fixed) / colonies);
    return Math.max(0, Math.floor((Game.cpu.limit * (1 - keepFree) - CpuAccount.total) / each));
  }

  // CPU a tick still free under the limit once the given share of it is
  // kept back. Nothing until there is something to go by.
  static headroom(keepFree = Tuning.CPU_KEEP_FREE): number | undefined {
    if (CpuAccount.ticks < Tuning.CPU_ACCOUNT_SETTLE_TICKS || CpuAccount.total <= 0) return undefined;
    return Game.cpu.limit * (1 - keepFree) - CpuAccount.total;
  }

  private static list(kind: Kind): Array<[string, number]> {
    const out: Array<[string, number]> = [];
    for (const [id, cost] of CpuAccount.average) if (id.startsWith(`${kind}:`)) out.push([id.slice(kind.length + 1), cost]);
    return out.sort((a, b) => b[1] - a[1]);
  }

  // The account in words, for the console (cpu()).
  static describe(colonies: number): string {
    const lines: string[] = [];
    const limit = Game.cpu.limit;
    lines.push(`CPU: ${CpuAccount.total.toFixed(1)} of ${limit} a tick on average over the last ${Math.min(CpuAccount.ticks, Math.round(1 / Tuning.CPU_ACCOUNT_ALPHA))} ticks or so; bucket ${Game.cpu.bucket}.`);
    const rooms = CpuAccount.list("room");
    if (rooms.length > 0) {
      lines.push("By colony (its processes and its creeps' work; walking is counted apart):");
      for (const [room, cost] of rooms) lines.push(`  ${room === "empire" ? "empire-wide processes" : room}: ${cost.toFixed(2)}`);
    }
    const roles = CpuAccount.list("role").filter(([, cost]) => cost >= 0.005);
    if (roles.length > 0) {
      lines.push("By kind of creep (carrying out tasks; the deciding is in the colony's processes):");
      for (const [role, cost] of roles) {
        const n = CpuAccount.lastHeads.get(role) ?? 0;
        lines.push(`  ${role}: ${cost.toFixed(2)}${n > 0 ? ` for ${n}, ${(cost / n).toFixed(3)} each` : ""}`);
      }
    }
    const types = CpuAccount.list("type").filter(([, cost]) => cost >= 0.05);
    if (types.length > 0) {
      lines.push("By kind of process, all colonies together:");
      for (const [type, cost] of types) lines.push(`  ${type}: ${cost.toFixed(2)}`);
    }
    const steps = CpuAccount.list("step").filter(([, cost]) => cost >= 0.02);
    if (steps.length > 0) {
      lines.push("Steps timed inside the costly ones, all colonies together:");
      for (const [step, cost] of steps) lines.push(`  ${step}: ${cost.toFixed(2)}`);
    }
    for (const [part, cost] of CpuAccount.list("part")) lines.push(`${part[0].toUpperCase()}${part.slice(1)}: ${cost.toFixed(2)}.`);
    const more = CpuAccount.roomFor(colonies);
    if (more !== undefined) {
      lines.push(`At this rate there is CPU for about ${more} more ${more === 1 ? "colony" : "colonies"} like ${colonies === 1 ? "this one" : "these"}, keeping ${Math.round(Tuning.CPU_KEEP_FREE * 100)} % of the limit free.`);
    }
    return lines.join("\n");
  }
}
