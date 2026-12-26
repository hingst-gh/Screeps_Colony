import { describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

// Writes planned bases and rampart designs for the Sim Lab's siege
// harness (project files, simlab/siege-testing-next-step-for-gemini.md,
// section 2.1 and 2.2). Nothing here runs in the game.
//
//   SIEGE_EXPORT_LIVE=<dir> SIEGE_EXPORT_OUT=<dir> npx vitest run test/export/SiegeExport.test.ts
//
// <dir of SIEGE_EXPORT_LIVE> holds, per room, ROOM-room-terrain.json and
// ROOM-room-objects.json as the game's API returns them
// (game/room-terrain?encoded=1 and game/room-objects). SIEGE_EXPORT_ROOMS
// names the rooms, comma separated.
//
// SIEGE_EXPORT_NAMES=W1N1=map-a,W2N2=map-b writes a room under another
// name, in file names and inside the files, for files that leave the
// project: the real names then stand only in private-names.json, which
// stays behind.
//
// For each room the bot itself is run on that terrain in the test
// simulator, from a lone spawn where ours stands, level by level with
// every building site finished at once. At levels 4 to 8 the base is
// written as a base stamp, and the bot's own wall planner is asked for
// each rampart design, which is written as an overlay.
const live = process.env.SIEGE_EXPORT_LIVE;
const out = process.env.SIEGE_EXPORT_OUT;

type P = { x: number; y: number };
const BOT_COVERS = ["spawn", "tower", "storage", "terminal", "factory", "powerSpawn", "nuker"];
const KEY_COVERS = [...BOT_COVERS, "link", "lab"];

// The road planner's way on real ground: roads 1, open ground 2, swamp 3.
function realPaths(sim: Sim, swamp: (x: number, y: number) => boolean): () => void {
  const proto = SimPos.prototype as unknown as { findPathTo: (target: SimPos | { pos: SimPos }, opts?: { range?: number }) => P[] };
  const old = proto.findPathTo;
  proto.findPathTo = function (this: SimPos, target: SimPos | { pos: SimPos }, opts: { range?: number } = {}): P[] {
    const goal = "pos" in target ? target.pos : target;
    if (goal.roomName !== this.roomName || this.roomName !== sim.roomName) return old.call(this, target, opts);
    const range = opts.range ?? 0;
    const road = new Set<number>();
    const shut = new Set<number>();
    for (const s of sim.structures) {
      if (s.pos.roomName !== sim.roomName) continue;
      if (s.structureType === "road") road.add(s.pos.x * 50 + s.pos.y);
      else if (s.structureType !== "rampart" && s.structureType !== "container") shut.add(s.pos.x * 50 + s.pos.y);
    }
    const dist = new Float64Array(2500).fill(Infinity);
    const prev = new Int32Array(2500).fill(-1);
    const buckets: number[][] = [];
    const push = (i: number, d: number): void => void (buckets[d] ??= []).push(i);
    const start = this.x * 50 + this.y;
    dist[start] = 0;
    push(start, 0);
    let end = -1;
    for (let d = 0; d < buckets.length && end < 0; d++) {
      for (const i of buckets[d] ?? []) {
        if (dist[i] !== d) continue;
        const x = Math.floor(i / 50);
        const y = i % 50;
        if (Math.max(Math.abs(goal.x - x), Math.abs(goal.y - y)) <= range) {
          end = i;
          break;
        }
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 1 || ny < 1 || nx > 48 || ny > 48) continue;
            const n = nx * 50 + ny;
            const atGoal = nx === goal.x && ny === goal.y;
            if (sim.isWall(sim.roomName, nx, ny) || (shut.has(n) && !atGoal)) continue;
            const c = d + (road.has(n) ? 1 : swamp(nx, ny) ? 3 : 2);
            if (c < dist[n]) {
              dist[n] = c;
              prev[n] = i;
              push(n, c);
            }
          }
        }
      }
    }
    const path: P[] = [];
    for (let i = end; i >= 0 && i !== start; i = prev[i]) path.push({ x: Math.floor(i / 50), y: i % 50 });
    return path.reverse();
  };
  return () => void (proto.findPathTo = old);
}

describe.skipIf(!live || !out)("export for the Sim Lab's siege harness", () => {
  const rooms = (process.env.SIEGE_EXPORT_ROOMS ?? "").split(",").filter(Boolean);
  it("writes a base stamp for levels 4 to 8 and every rampart design as an overlay", () => {
    const tuning = Tuning as unknown as Record<string, unknown>;
    const kept = { hold: tuning.SOURCE_LINE_HOLD, shield: tuning.SOURCE_LINE_SHIELD, each: tuning.SOURCE_LINE_EXTRA_EACH, all: tuning.SOURCE_LINE_EXTRA_ALL };
    const index: unknown[] = [];
    const names = new Map((process.env.SIEGE_EXPORT_NAMES ?? "").split(",").filter(Boolean).map((pair) => pair.split("=") as [string, string]));
    // The test simulator has no commodity table; the trade process reads one from level 6.
    const g = globalThis as unknown as Record<string, unknown>;
    g.COMMODITIES = { battery: { amount: 50, cooldown: 10, components: { energy: 600 } }, energy: { amount: 500, cooldown: 10, components: { battery: 50 } } };
    mkdirSync(out!, { recursive: true });
    try {
      for (const room of rooms) {
        const terrain: string = JSON.parse(readFileSync(`${live}/${room}-room-terrain.json`, "utf8")).terrain[0].terrain;
        const objects: Array<{ type: string; x: number; y: number; mineralType?: string }> = JSON.parse(readFileSync(`${live}/${room}-room-objects.json`, "utf8")).objects;
        const rock = (x: number, y: number): boolean => (Number(terrain[y * 50 + x]) & 1) === 1;
        const swamp = (x: number, y: number): boolean => (Number(terrain[y * 50 + x]) & 2) === 2;
        const label = names.get(room) ?? room;
        // The ground itself, so a base can be loaded on a map that is not there yet: 0 open, 1 rock, 2 swamp, row by row.
        writeFileSync(`${out}/${label}-terrain.json`, JSON.stringify({ room: label, terrain: [...terrain].map((c) => (Number(c) & 1 ? "1" : Number(c) & 2 ? "2" : "0")).join("") }));
        const sim = new Sim(room);
        for (let x = 0; x < 50; x++) for (let y = 0; y < 50; y++) if (rock(x, y)) sim.walls.add(`${x},${y}`);
        const spawn = objects.find((o) => o.type === "spawn")!;
        const ctl = objects.find((o) => o.type === "controller")!;
        sim.addStructure("spawn", spawn.x, spawn.y, 300);
        for (const s of objects.filter((o) => o.type === "source")) sim.addSource(s.x, s.y);
        sim.controller.pos = new SimPos(ctl.x, ctl.y, room);
        const ore = objects.find((o) => o.type === "mineral");
        if (ore) sim.minerals.push({ id: "mineral1", pos: new SimPos(ore.x, ore.y, room), mineralType: ore.mineralType ?? "Z", mineralAmount: 50000 });
        const restore = realPaths(sim, swamp);
        const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
        kernel.onAct(() => CreepRunner.runAll());
        const run = (ticks: number): void => {
          for (let i = 0; i < ticks; i++) {
            kernel.tick();
            if (kernel.lastTick.crashed > 0) throw new Error(`a process crashed on tick ${sim.time} in ${room}:\n${sim.logs.filter((l) => l.includes("ERROR")).slice(-3).join("\n")}`);
            sim.step();
            if (i % 5 === 0) {
              for (const s of [...sim.sites]) {
                sim.sites.splice(sim.sites.indexOf(s), 1);
                // A rampart site is dropped, not built: designs come as overlays.
                if (s.structureType !== "rampart") sim.addStructure(s.structureType, s.pos.x, s.pos.y, 0);
              }
            }
            const st = sim.structures.find((s) => s.structureType === "storage");
            if (st?.store) st.store.energy = 400000;
          }
        };
        try {
          for (let level = 2; level <= 8; level++) {
            sim.controller.level = level;
            tuning.SOURCE_LINE_HOLD = true;
            run(1500);
            if (level < 4) continue;
            const mine = sim.structures.filter((s) => s.pos.roomName === room && s.structureType !== "rampart");
            const structures = mine.filter((s) => s.structureType !== "road" || !rock(s.pos.x, s.pos.y)).map((s) => ({ type: s.structureType, x: s.pos.x, y: s.pos.y }));
            const count: Record<string, number> = {};
            for (const s of structures) count[s.type] = (count[s.type] ?? 0) + 1;
            const baseFile = `${label}-rcl${level}-base.json`;
            writeFileSync(
              `${out}/${baseFile}`,
              JSON.stringify({
                room: label,
                rcl: level,
                structures,
                meta: {
                  from: "the owner's bot, run on this room's terrain in its test simulator with every site finished at once",
                  sources: sim.sources.filter((s) => s.pos.roomName === room).map((s) => ({ x: s.pos.x, y: s.pos.y })),
                  controller: { x: ctl.x, y: ctl.y },
                  note: "No ramparts and no walls: those come from the overlays.",
                },
              }),
            );
            const hits = Tuning.RAMPART_HITS[level] ?? 0;
            const at = (types: string[]): P[] => structures.filter((s) => types.includes(s.type)).map((s) => ({ x: s.x, y: s.y }));
            // The bot's own planner, asked once for each way of drawing the line.
            const ask = (shield: "range" | "miner" | undefined): { line: P[]; cover: P[]; sources: string[] } => {
              const colony = (): NonNullable<typeof Memory.colonies>[string] => Memory.colonies![room];
              tuning.SOURCE_LINE_HOLD = shield === undefined;
              if (shield) tuning.SOURCE_LINE_SHIELD = shield;
              tuning.SOURCE_LINE_EXTRA_EACH = 60;
              tuning.SOURCE_LINE_EXTRA_ALL = 60;
              delete colony().wall;
              sim.structures = sim.structures.filter((s) => s.structureType !== "rampart");
              for (let i = 0; i < 400 && !colony().wall; i++) {
                kernel.tick();
                sim.step();
                for (const s of [...sim.sites]) if (s.structureType === "rampart") sim.sites.splice(sim.sites.indexOf(s), 1);
              }
              expect(colony().wall, `no line planned in ${room} at level ${level}: ${Explain.explain(kernel, `Walls ${room}`)}`).toBeDefined();
              const wall = colony().wall!;
              const tiles = (list: number[] | undefined): P[] => (list ?? []).map((t) => ({ x: Math.floor(t / 50), y: t % 50 }));
              return { line: tiles(wall.n ?? wall.t), cover: tiles(wall.o), sources: [] };
            };
            const today = ask(undefined);
            const tight = ask("miner");
            const wide = ask("range");
            tuning.SOURCE_LINE_HOLD = true;
            delete Memory.colonies![room].wall;
            // With links at the sources no road has to be held: the line
            // round the base, and a rampart over each miner and its link.
            const boxes = structures.filter((s) => s.type === "container" && sim.sources.some((src) => Math.max(Math.abs(src.pos.x - s.x), Math.abs(src.pos.y - s.y)) <= 1));
            const sourceLinks = structures.filter((s) => s.type === "link" && boxes.some((b) => Math.max(Math.abs(b.x - s.x), Math.abs(b.y - s.y)) <= 1));
            const lines: Array<[string, string, P[]]> = [
              ["today", "The line round the base alone, as the bot draws it today. Sources outside it unless the ground puts them inside.", today.line],
              ["today-miners", "Today's line, and a rampart over each miner and the link beside it. For a room whose sources send by link.", [...today.line, ...boxes, ...sourceLinks]],
              ["tight", "One line round base, miners and their roads, as short as can be, and a rampart over each miner within range of fire.", [...tight.line, ...tight.cover]],
              ["wide", "One line that keeps every enemy 3 tiles from miners and their roads (or ramparts over the tiles within range, whichever is fewer).", [...wide.line, ...wide.cover]],
            ];
            const inner: Array<[string, string, P[]]> = [
              ["bare", "No rampart over any building.", []],
              ["bot", "Ramparts over spawns, towers, storage, terminal, factory, power spawn and nuker: what the bot builds today.", at(BOT_COVERS)],
              ["key", "As bot, and over links and labs too.", at(KEY_COVERS)],
            ];
            for (const [lineName, lineWhat, lineTiles] of lines) {
              for (const [innerName, innerWhat, innerTiles] of inner) {
                const seen = new Set<number>();
                const ramparts = [...lineTiles, ...innerTiles].filter((p) => !seen.has(p.x * 50 + p.y) && seen.add(p.x * 50 + p.y)).map((p) => ({ type: "rampart", x: p.x, y: p.y, hits }));
                const file = `${label}-rcl${level}-ramparts-${lineName}-${innerName}.json`;
                writeFileSync(`${out}/${file}`, JSON.stringify({ room: label, rcl: level, name: `${lineName}-${innerName}`, structures: ramparts, meta: { line: lineWhat, inner: innerWhat, hits: `${hits} each: the bot's peace goal at level ${level}` } }));
                index.push({ room: label, rcl: level, terrain: `${label}-terrain.json`, base: baseFile, ramparts: file, line: lineName, inner: innerName, lineTiles: new Set(lineTiles.map((p) => p.x * 50 + p.y)).size, innerTiles: innerTiles.length, total: ramparts.length, buildings: count });
              }
            }
          }
        } finally {
          restore();
        }
      }
    } finally {
      delete g.COMMODITIES;
      tuning.SOURCE_LINE_HOLD = kept.hold;
      tuning.SOURCE_LINE_SHIELD = kept.shield;
      tuning.SOURCE_LINE_EXTRA_EACH = kept.each;
      tuning.SOURCE_LINE_EXTRA_ALL = kept.all;
    }
    writeFileSync(`${out}/index.json`, JSON.stringify(index, null, 1));
    if (names.size > 0) writeFileSync(`${out}/private-names.json`, JSON.stringify(Object.fromEntries(names), null, 1));
    expect(index.length).toBe(rooms.length * 5 * 12);
  }, 1200000);
});
