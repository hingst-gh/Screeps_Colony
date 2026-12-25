import { writeFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { EmpireRun, Reading } from "../helpers/empire";

// Long measuring runs, only made when asked for:
//   EMPIRE_OUT=<file> npx vitest run test/empire/Scale.test.ts    growth as colonies are added
//   PRESSURE_OUT=<file> npx vitest run test/empire/Scale.test.ts  the same empire with too little CPU
const OUT = process.env.EMPIRE_OUT;
const PRESSURE = process.env.PRESSURE_OUT;

describe("the bot as an empire", () => {
  it.skipIf(!OUT)("measures growth as colonies are added", () => {
    const run = new EmpireRun("W21S27");
    const lines: string[] = [];
    const note = (label: string, r: Reading): void => {
      lines.push(`${label}: colonies ${r.colonies}, creeps ${r.creeps}, processes ${r.processes}, Memory ${r.memory} bytes, searches ${r.searches.toFixed(2)}/tick, moves ${r.moves.toFixed(1)}/tick, other intents ${r.intents.toFixed(1)}/tick, ${r.ms.toFixed(2)} ms/tick, skipped ${r.skipped.toFixed(2)}/tick, thrift ${Memory.thrift?.level ?? 0}`);
      lines.push(r.parts);
      const sizes = Object.entries(Memory as unknown as Record<string, unknown>).map(([k, v]) => [k, JSON.stringify(v ?? null).length] as const).sort((a, b) => b[1] - a[1]).slice(0, 8);
      lines.push("  Memory by key: " + sizes.map(([k, n]) => `${k} ${n}`).join(", "));
    };
    run.colony("W21S27", 8);
    for (const o of ["W20S27", "W21S26", "W22S27", "W21S28"]) run.outland(o);
    run.run(1500);
    note("1 colony", run.run(500));
    run.colony("W23S27", 6);
    for (const o of ["W23S26", "W24S27", "W23S28"]) run.outland(o);
    run.run(1500);
    note("2 colonies", run.run(500));
    run.colony("W21S29", 4);
    for (const o of ["W20S29", "W22S29", "W21S30"]) run.outland(o);
    run.run(1500);
    note("3 colonies", run.run(500));
    run.colony("W23S29", 2);
    for (const o of ["W24S29", "W23S30"]) run.outland(o);
    run.run(1500);
    note("4 colonies", run.run(500));
    run.colony("W25S27", 7);
    for (const o of ["W25S26", "W26S27", "W25S28"]) run.outland(o);
    run.run(1500);
    note("5 colonies", run.run(500));
    writeFileSync(OUT!, lines.join("\n") + "\n");
    expect(lines.length).toBeGreaterThan(0);
  }, 600000);

  it.skipIf(!PRESSURE)("under CPU pressure", () => {
    const lines: string[] = [];
    for (const limit of [1000, 14, 11, 8]) {
      const run = new EmpireRun("W21S27");
      run.colony("W21S27", 8);
      for (const o of ["W20S27", "W21S26", "W22S27", "W21S28"]) run.outland(o);
      run.colony("W23S27", 6);
      for (const o of ["W23S26", "W24S27", "W23S28"]) run.outland(o);
      run.colony("W21S29", 4);
      for (const o of ["W20S29", "W22S29", "W21S30"]) run.outland(o);
      run.colony("W23S29", 2);
      for (const o of ["W24S29", "W23S30"]) run.outland(o);
      run.model = { limit: 1000, bucket: 10000 };
      run.run(1500);
      run.model = { limit, bucket: 3000 };
      run.skippedBy = {};
      for (let part = 0; part < 12; part++) {
        const h = run.sim.harvested + run.sim.remoteHarvested;
        const u = run.sim.upgraded;
        const r = run.run(500);
        const cost = 1 + 0.2 * (r.intents + r.moves) + 0.02 * 0;
        lines.push(`limit ${limit}, ticks ${part * 500}-${part * 500 + 500}: bucket ${Math.round(run.model.bucket)}, creeps ${r.creeps}, orders ${(r.intents + r.moves).toFixed(1)}/tick (about ${cost.toFixed(1)} CPU), dug ${((run.sim.harvested + run.sim.remoteHarvested - h) / 500).toFixed(1)}/tick, upgraded ${((run.sim.upgraded - u) / 500).toFixed(1)}/tick, skipped ${r.skipped.toFixed(2)}/tick, thrift ${Memory.thrift?.level ?? 0}`);
      }
      lines.push("  skipped by kind: " + Object.entries(run.skippedBy).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", "));
    }
    writeFileSync(PRESSURE!, lines.join("\n") + "\n");
  }, 900000);
});
