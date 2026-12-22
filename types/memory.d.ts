// Shapes of what the bot keeps in Memory. Memory survives between ticks and
// between code uploads; everything else can vanish at any time.
type LogLevel = "debug" | "info" | "warn" | "error";

interface KernelMemory {
  processes: { [pid: string]: import("../src/kernel/ProcessRecord").ProcessRecord };
  nextPid: number;
}

interface LogMemory {
  level: LogLevel;
  tags: { [tag: string]: LogLevel };
}

interface Memory {
  schema?: number;
  kernel?: KernelMemory;
  log?: LogMemory;
}
