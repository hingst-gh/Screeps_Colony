// A stand-in for the Screeps game globals, so kernel logic can be tested
// without a server. Only what the code under test touches is provided.
export interface MockRoom {
  name: string;
  my: boolean;
  level?: number;
  energyAvailable?: number;
  energyCapacityAvailable?: number;
}

export interface MockGame {
  setCpuUsed(used: number): void;
  setTick(tick: number): void;
  nextTick(): void;
  setRooms(rooms: MockRoom[]): void;
  logs: string[];
  notifications: string[];
}

export function mockGame(opts: { tick?: number; limit?: number; bucket?: number; memory?: object } = {}): MockGame {
  const g = globalThis as unknown as Record<string, unknown>;
  let used = 0;
  const logs: string[] = [];
  const notifications: string[] = [];
  const game = {
    time: opts.tick ?? 1000,
    cpu: { limit: opts.limit ?? 60, bucket: opts.bucket ?? 5000, getUsed: () => used },
    creeps: {} as Record<string, unknown>,
    rooms: {} as Record<string, unknown>,
    notify: (message: string) => notifications.push(message),
  };
  g.Game = game;
  g.Memory = opts.memory ?? {};
  g.console = { ...console, log: (...args: unknown[]) => logs.push(args.join(" ")) };
  g.global = g;
  return {
    setCpuUsed: (n) => (used = n),
    setTick: (t) => (game.time = t),
    nextTick: () => (game.time += 1),
    setRooms: (rooms) => {
      game.rooms = {};
      for (const r of rooms) {
        game.rooms[r.name] = {
          name: r.name,
          controller: { my: r.my, level: r.level ?? 1 },
          energyAvailable: r.energyAvailable ?? 300,
          energyCapacityAvailable: r.energyCapacityAvailable ?? 300,
        };
      }
    },
    logs,
    notifications,
  };
}
