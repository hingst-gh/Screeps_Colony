#!/usr/bin/env node
// Talks to a Screeps server through its web API: deploy code, switch the
// active code branch, run console commands and read Memory.
//
// The auth token comes from the SCREEPS_TOKEN environment variable and is
// never written to disk or printed. Create one at
// https://screeps.com/a/#!/account/auth-tokens
//
// Settings (environment variables):
//   SCREEPS_TOKEN    required  the auth token
//   SCREEPS_SERVER   optional  default https://screeps.com
//                              (season world: https://screeps.com/season,
//                              with SCREEPS_SHARD=shardSeason and branch default)
//   SCREEPS_SHARD    optional  default shard1
//   SCREEPS_BRANCH   optional  default colony (the code branch deploys go to)
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";
import { gunzipSync } from "node:zlib";
import { RateMeter } from "./rateMeter.mjs";

const SERVER = (process.env.SCREEPS_SERVER || "https://screeps.com").replace(/\/$/, "");
const SHARD = process.env.SCREEPS_SHARD || "shard1";
const BRANCH = process.env.SCREEPS_BRANCH || "colony";

const meter = new RateMeter(join(tmpdir(), "screeps-api-limits.json"));

// Deploying and switching branches may use the quota that is held back from
// every other command, including the reads they check their work with.
const ESSENTIAL = ["deploy", "activate"].includes(process.argv[2]);

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

async function api(method, path, { query, body } = {}) {
  const token = process.env.SCREEPS_TOKEN;
  if (!token) fail("SCREEPS_TOKEN is not set");
  const allowed = meter.check(method, path, ESSENTIAL);
  if (allowed.refuse) fail(`not sent, to stay inside the API limits. ${allowed.refuse}`);
  if (allowed.wait > 0) {
    console.error(`waiting ${Math.ceil(allowed.wait / 1000)}s for the API limit to renew`);
    await new Promise((done) => setTimeout(done, allowed.wait + 500));
  }
  const url = new URL(`${SERVER}/api/${path}`);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: { "X-Token": token, "Content-Type": "application/json; charset=utf-8" },
    body: body ? JSON.stringify(body) : undefined,
  });
  meter.record(method, path, res.status, (name) => res.headers.get(name));
  const text = await res.text();
  if (res.status === 429) fail(`rate limited by the server: ${text}`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail(`${method} ${path} returned HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok || data.error) fail(`${method} ${path} failed: ${data.error || res.status}`);
  return data;
}

// Screeps returns large values as "gz:" followed by base64 gzip.
function unpack(value) {
  if (typeof value === "string" && value.startsWith("gz:")) {
    return JSON.parse(gunzipSync(Buffer.from(value.slice(3), "base64")).toString("utf8"));
  }
  return value;
}

async function branches() {
  return (await api("GET", "user/branches")).list;
}

async function savedModules(branch) {
  return (await api("GET", "user/code", { query: { branch } })).modules || {};
}

function readModules(dir) {
  const modules = {};
  for (const file of readdirSync(dir)) {
    if (file.endsWith(".js")) modules[basename(file, ".js")] = readFileSync(join(dir, file), "utf8");
  }
  if (!modules.main) fail(`${dir} has no main.js. Run "npm run build" first.`);
  return modules;
}

const commands = {
  // Who the token belongs to, and which branch runs the world.
  async status() {
    const me = await api("GET", "auth/me");
    console.log(`user: ${me.username}  gcl points: ${me.gcl}  cpu: ${me.cpu}`);
    for (const b of await branches()) {
      console.log(`branch ${b.branch}${b.activeWorld ? "  <- ACTIVE on the world" : ""}`);
    }
  },

  // Uploads dist/ to a code branch. It never changes which branch is
  // active, so uploading cannot disturb a running colony unless the
  // target branch is already the active one.
  async deploy(branch = BRANCH) {
    const modules = readModules("dist");
    const list = await branches();
    const target = list.find((b) => b.branch === branch);
    if (!target) {
      // An empty "branch" means: copy no existing branch, use defaultModules.
      await api("POST", "user/clone-branch", { body: { branch: "", newName: branch, defaultModules: modules } });
      console.log(`created branch ${branch}`);
    } else {
      if (target.activeWorld) console.log(`note: ${branch} is the ACTIVE branch, this goes live now`);
      await api("POST", "user/code", { body: { branch, modules } });
    }
    // The server answers ok even to a request it did not understand, so read
    // the code back instead of trusting the answer.
    const saved = await savedModules(branch);
    for (const [name, code] of Object.entries(modules)) {
      if (saved[name] !== code) fail(`upload not confirmed: ${name} on ${branch} differs from dist/`);
    }
    const size = Object.values(modules).reduce((n, m) => n + m.length, 0);
    console.log(`uploaded and verified ${Object.keys(modules).length} module(s), ${size} bytes, to branch ${branch}`);
  },

  // Makes a branch the one that runs the world. This is the go-live and
  // the roll-back switch.
  async activate(branch) {
    if (!branch) fail("usage: activate <branch>");
    const list = await branches();
    if (!list.some((b) => b.branch === branch)) fail(`no branch named ${branch}`);
    const before = list.find((b) => b.activeWorld)?.branch;
    await api("POST", "user/set-active-branch", { body: { branch, activeName: "activeWorld" } });
    const after = (await branches()).find((b) => b.activeWorld)?.branch;
    if (after !== branch) fail(`switch not confirmed: ${after} is still the active branch`);
    console.log(`active branch: ${before} -> ${after}`);
  },

  // Saves a branch's code to a local file, for backups.
  async pull(branch, outFile) {
    if (!branch) fail("usage: pull <branch> [file]");
    const data = await api("GET", "user/code", { query: { branch } });
    const json = JSON.stringify(data.modules, null, 2);
    if (outFile) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(outFile, json);
      console.log(`saved ${Object.keys(data.modules).length} module(s) to ${outFile}`);
    } else console.log(json);
  },

  // Runs an expression in the game console, for example: console "tree()"
  // The output appears in the game console, not here.
  async console(...words) {
    const expression = words.join(" ");
    if (!expression) fail('usage: console "<expression>"');
    await api("POST", "user/console", { body: { expression, shard: SHARD } });
    console.log("sent");
  },

  // Prints Memory, or one part of it: memory colonies.W24S27
  async memory(path = "") {
    const data = await api("GET", "user/memory", { query: { path, shard: SHARD } });
    console.log(JSON.stringify(unpack(data.data), null, 2));
  },

  // Prints a raw memory segment (0 to 99).
  async segment(id) {
    if (id === undefined) fail("usage: segment <0-99>");
    const data = await api("GET", "user/memory-segment", { query: { segment: id, shard: SHARD } });
    console.log(unpack(data.data));
  },

  // What is left of each API limit, as the server last reported it. Makes
  // no call of its own.
  async limits() {
    for (const line of meter.describe()) console.log(line);
  },

  // What is in a room right now: structures, sites and creeps. Hits show only
  // when something is damaged, and in an owned room anything that belongs to
  // someone else is marked.
  async look(name) {
    if (!name) fail("usage: look <room>");
    const { time } = await api("GET", "game/time", { query: { shard: SHARD } });
    const { objects } = await api("GET", "game/room-objects", { query: { room: name, shard: SHARD } });
    const owner = objects.find((o) => o.type === "controller")?.user;
    console.log(`tick ${time}`);
    for (const o of [...objects].sort((a, b) => a.type.localeCompare(b.type))) {
      const kind = o.type === "constructionSite" ? `site ${o.structureType}` : o.type;
      const facts = [o.name, o.level && `level ${o.level}`, o.progress !== undefined && `progress ${o.progress}`];
      const energy = o.store ? (o.store.energy ?? 0) : o.energy;
      if (energy !== undefined) facts.push(`energy ${energy}`);
      if (o.hits < o.hitsMax) facts.push(`hits ${o.hits}/${o.hitsMax}`);
      if (owner && o.user && o.user !== owner) facts.push("NOT OURS");
      console.log(`${kind} ${o.x},${o.y}  ${facts.filter(Boolean).join("  ")}`);
    }
  },

  // Room summary: controller, energy and creep counts as the server sees them.
  async room(name) {
    if (!name) fail("usage: room <name>");
    const data = await api("GET", "game/room-overview", { query: { room: name, shard: SHARD, interval: 8 } });
    console.log(JSON.stringify({ owner: data.owner, totals: data.totals }, null, 2));
  },
};

const [name, ...args] = process.argv.slice(2);
if (!name || !commands[name]) {
  console.log(`usage: node scripts/screeps.mjs <${Object.keys(commands).join("|")}> [args]`);
  process.exit(name ? 1 : 0);
}
await commands[name](...args);
