import { RoomCosts } from "../../movement/RoomCosts";
import { Mover } from "../../movement/Mover";
import { ColonyStore } from "../../colony/ColonyStore";
import { Rules } from "../../conduct/Rules";
import { Conduct } from "../../conduct/Conduct";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { DefenceBoosts } from "../../labs/DefenceBoosts";
import { LabBoosts } from "../../labs/LabBoosts";
import { LabDesk } from "../../labs/LabDesk";
import { GuardPool } from "../../defense/GuardPool";
import { GuardPlan } from "../../defense/GuardPlan";
import { SquadPlan, SQUAD_KINDS, type BoostedPart, type SquadBoosts, type SquadChoice, type SquadForms, type SquadKind, type SquadMix } from "../../combat/SquadPlan";
import type { Raider } from "../../combat/DefencePlan";
import type { Habit } from "../../combat/Playbooks";
import { Intel } from "../../world/Intel";
import { SafeRoute } from "../../world/SafeRoute";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";
import { ScoutProcess } from "./ScoutProcess";

interface GuardJob {
  room: string;
  want: number;
  why: string;
  mix: SquadMix;
  forms?: SquadForms; // the body of each kind; the largest the room makes when left out
  mine?: SquadMix; // the part this colony makes, when a sister makes the rest
  helper?: string; // the sister colony that makes the rest
  lead?: string; // the colony that planned the squad, when this one makes a part of it
}

// Keeps the rooms next door workable. When armed Invader creeps or a weak
// Invader core (level 0, the kind that only reserves the controller) are
// seen in a neighbouring room with sources, it orders guards, sends them
// there and has them fight. Without this, harvesters wait at home until
// the Invaders die of age, and a core shuts a room for good.
//
// Guards fight the game's own Invaders, and in a room where we dig also
// the fighting creeps of a player who has attacked us before (Conduct
// calls them Hostile). They never fire on anyone else: a Neutral
// player's army, an ally's or a league partner's is left alone. Against
// players the guards are ranged and keep their distance, because raiders
// do the same and a close fighter never reaches them.
export class GuardProcess extends ColonyChild {
  static readonly TYPE = "guard";

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const body = Bodies.build("guard", view.room.energyCapacityAvailable);
    const lines: string[] = [];
    const jobs: GuardJob[] = [];

    // The rooms next door, and any room further off where we dig.
    const worked = (this.colony.outposts?.sources ?? []).map((s) => s.room);
    // Raiders make the colony give up a source at once, so the rooms it
    // dug in until lately count as well.
    const dug = (this.state.dug as { [room: string]: number } | undefined) ?? {};
    for (const room of worked) dug[room] = Game.time;
    for (const room of Object.keys(dug)) if (Game.time - dug[room] > Tuning.GUARD_DUG_MEMORY) delete dug[room];
    this.state.dug = dug;
    // Rooms a sister colony cannot clear by itself and asked help for.
    const asked: string[] = [];
    for (const [name, c] of Object.entries(Memory.colonies ?? {})) {
      if (name === home) continue;
      for (const [room, at] of Object.entries(c.guardHelp ?? {})) {
        if (Game.time - at <= Tuning.GUARD_HELP_TICKS && Game.map.getRoomLinearDistance(home, room) <= Tuning.GUARD_HELP_RANGE) asked.push(room);
      }
    }
    // Squads a sister colony planned and asked this one to make part of.
    const lent: Array<{ room: string; from: string; share: NonNullable<ColonyMemory["guardShare"]>[string] }> = [];
    for (const [name, c] of Object.entries(Memory.colonies ?? {})) {
      if (name === home) continue;
      for (const [room, share] of Object.entries(c.guardShare ?? {})) {
        if (share.to === home && Game.time - share.at <= Tuning.GUARD_HELP_TICKS) lent.push({ room, from: name, share });
      }
    }
    // A sister colony that could make part of a squad for a room: one
    // with a spawn and no trouble of her own, near the place.
    const sisterFor = (room: string): { name: string; capacity: number } | undefined => {
      let best: { name: string; capacity: number; range: number } | undefined;
      for (const [name, c] of Object.entries(Memory.colonies ?? {})) {
        const there = Game.rooms[name];
        if (name === home || name === room || !there?.controller?.my || (c.threat ?? 0) >= 2) continue;
        if (lent.some((l) => l.from === name)) continue;
        const range = Game.map.getRoomLinearDistance(name, room);
        if (range > Tuning.GUARD_POOL_RANGE || !Object.values(Game.spawns).some((s) => s.pos.roomName === name)) continue;
        if (!best || range < best.range || (range === best.range && there.energyCapacityAvailable > best.capacity)) best = { name, capacity: there.energyCapacityAvailable, range };
      }
      return best;
    };
    // What a room's sources bring per tick while it is open, for all
    // our colonies: the sources in it and those reached through it.
    // A shut room's sources drop out of the plan for a while, so a
    // room we dug in lately counts with the sources noted there.
    const income = (room: string): number =>
      Math.max(
        Object.values(Memory.colonies ?? {}).reduce(
          (sum, c) => sum + (c.outposts?.sources ?? []).filter((x) => x.room === room || (x.via ?? []).includes(room)).reduce((n, x) => n + x.capacity / ENERGY_REGEN_TIME, 0),
          0,
        ),
        dug[room] !== undefined || asked.includes(room) ? ((Intel.of(room)?.sources.length ?? 0) * SOURCE_ENERGY_NEUTRAL_CAPACITY) / ENERGY_REGEN_TIME : 0,
      );
    // One evaluation for Invaders and a hostile player's force alike:
    // the cheapest mix of guards, ranged guards and healers that wins
    // in the battle model (combat/SquadPlan.ts), set against what the
    // room brings in the time won. A squad that costs no more than two
    // guards goes without that sum, as guards always did. The owner
    // can set a room's mix by hand: squad("ROOM", guards, ranged, healers).
    const capacity = view.room.energyCapacityAvailable;
    const free = 2 * Bodies.cost(body);
    // What the labs can spare for a squad: for each kind of fighting
    // part the strongest compound the room holds beyond the reserve for
    // its own defenders and what waiting creeps were promised.
    const boostFail = this.state.boostFail as number | undefined;
    let boosts: SquadBoosts | undefined;
    if (this.colony.labs && LabBoosts.ready(home) && (boostFail === undefined || Game.time - boostFail >= Tuning.SQUAD_BOOST_RETRY_TICKS)) {
      const stock = LabDesk.look(view, this.colony)?.stock ?? {};
      const promised: Record<string, number> = {};
      for (const entry of Object.values(this.colony.boosts ?? {})) for (const [c, n] of Object.entries(entry.need)) promised[c] = (promised[c] ?? 0) + n;
      for (const [part, tiers] of Object.entries(DefenceBoosts.TIERS)) {
        const i = tiers.findIndex((c) => (stock[c] ?? 0) - (promised[c] ?? 0) - Tuning.SQUAD_BOOST_RESERVE >= LAB_BOOST_MINERAL);
        if (i >= 0) (boosts ??= {})[part as BoostedPart] = { compound: tiers[i], tier: 3 - i, have: (stock[tiers[i]] ?? 0) - (promised[tiers[i]] ?? 0) - Tuning.SQUAD_BOOST_RESERVE };
      }
    }
    const boostSig = boosts ? Object.values(boosts).map((b) => `${b.compound}${Math.floor(b.have / 300)}`).join(",") : "";
    const kept = (this.state.squads as { [room: string]: { sig: string; t: number; choice: SquadChoice; n?: number; power?: number } } | undefined) ?? {};
    const live: typeof kept = {};
    const single = (kind: SquadKind): SquadMix => SquadPlan.mix({ [kind]: 1 });
    const answerFor = (enemies: Raider[], room: string, until: number, habit: Habit, always = false, kinds: SquadKind[] = SQUAD_KINDS): { mix: SquadMix; forms?: SquadForms; want: number; why: string; text: string } => {
      const none = SquadPlan.none();
      const full = SquadPlan.full(capacity);
      const set = Memory.squads?.[room];
      if (set) {
        // A kind the room cannot make at all is left out.
        const mix = SquadPlan.mix({ guard: set.guard, defender: set.defender, archer: set.archer, medic: set.medic });
        const forms = { ...full };
        for (const kind of SQUAD_KINDS) {
          if (full[kind].sets === 0) mix[kind] = 0;
          else if (set.forms?.[kind]) forms[kind] = SquadPlan.fit(kind, set.forms[kind], capacity);
        }
        const choice = SquadPlan.given(enemies, mix, forms, habit, full);
        return { mix, forms, want: choice.size, why: "", text: choice.text };
      }
      const sig = `${capacity}|${sisterFor(room) ? "p" : ""}${boostSig}|${habit}|${kinds.join("")}|${enemies.map((e) => `${e.attack},${e.ranged},${e.heal},${Math.round((e.hits ?? 0) / 200)}`).join(";")}`;
      const old = kept[room];
      // With a sister to make part of it, a squad may be twice the
      // size where none of the usual size wins.
      const sister = sisterFor(room);
      const pick = (): SquadChoice => {
        const first = SquadPlan.choose(enemies, capacity, Tuning.GUARD_SQUAD_MAX, habit, kinds, 1, boosts);
        if (first.wins || !sister) return first;
        const large = SquadPlan.choose(enemies, capacity, 2 * Tuning.GUARD_SQUAD_MAX, habit, kinds, Tuning.GUARD_SQUAD_MAX + 1);
        return large.wins ? large : first;
      };
      // A group that only got weaker (the fight is on) keeps the squad
      // chosen for it: nothing is worked out anew tick by tick.
      const power = enemies.reduce((sum, e) => sum + e.attack + e.ranged + e.heal, 0);
      const weaker = old !== undefined && old.sig !== sig && old.sig.split("|", 4).join("|") === sig.split("|", 4).join("|") && enemies.length <= (old.n ?? 0) && power <= (old.power ?? 0);
      const same = old !== undefined && (old.sig === sig || weaker);
      // A weakened group keeps its squad for as long as it is seen, not
      // only for the usual time: 102 ticks into a fight an Invader with a
      // few hits left was judged anew, and a second, tiny guard of
      // another kind was made the tick it died (seen live).
      const choice = old && same && (weaker || Game.time - old.t < Tuning.SQUAD_CHOICE_TICKS) ? old.choice : pick();
      live[room] = old && old.choice === choice ? old : { sig, t: Game.time, choice, n: enemies.length, power };
      if (!choice.wins || choice.size === 0) return { mix: none, want: 0, why: choice.text, text: choice.text };
      if (!always && choice.cost > free) {
        const lead = SQUAD_KINDS.reduce((sum, kind) => sum + choice.mix[kind] * SquadPlan.body(kind, choice.forms[kind]).length * CREEP_SPAWN_TIME, 0) / Math.max(1, view.spawns.length + (sister ? 1 : 0));
        const left = Math.max(0, Math.round(until - Game.time - lead - Tuning.GUARD_SQUAD_WALK_TICKS));
        const gain = Math.round(income(room) * left);
        if (choice.cost > gain * Tuning.GUARD_SQUAD_WORTH) {
          return { mix: none, want: 0, why: `${SquadPlan.words(choice.mix, choice.forms, full)} would win but cost ${choice.cost} energy, more than the ${gain} the room's sources bring in the ${left} ticks won`, text: choice.text };
        }
      }
      return { mix: choice.mix, forms: choice.forms, want: choice.size, why: "", text: choice.text };
    };
    // The enemy creeps one by one where they were noted so, else the
    // group's totals shared out evenly.
    const spread = (n: number, attack: number, ranged: number, heal: number, hits: number): Raider[] =>
      Array.from({ length: Math.max(1, n) }, () => ({ attack: attack / Math.max(1, n), ranged: ranged / Math.max(1, n), heal: heal / Math.max(1, n), work: 0, hits: hits / Math.max(1, n) }));
    const invaders = (npc: NonNullable<RoomIntelMemory["npc"]>): Raider[] =>
      npc.u && npc.u.length > 0 ? npc.u.map(([attack, ranged, heal, hits, tough, soak]) => ({ attack, ranged, heal, work: 0, hits, ...(tough ? { tough, soak: (soak ?? 10) / 10 } : {}) })) : spread(npc.n, npc.attack, npc.ranged, npc.heal, npc.hits);
    const help: { [room: string]: number } = {};
    // Guards of ours that died in a room while its enemies lived.
    const lostTo = (this.state.lostTo ??= {}) as { [room: string]: { n: number; at: number } };
    const away = (this.state.away ??= {}) as { [name: string]: { room: string; life: number } };
    for (const [name, was] of Object.entries(away)) {
      if (Game.creeps[name]) continue;
      delete away[name];
      // Not of age: it was killed.
      if (was.life > 20 && Intel.unsafe(was.room)) {
        const entry = (lostTo[was.room] ??= { n: 0, at: Game.time });
        entry.n++;
        entry.at = Game.time;
      }
    }
    for (const room of Object.keys(lostTo)) if (Game.time - lostTo[room].at >= Tuning.GUARD_LOST_MEMORY || !Intel.unsafe(room)) delete lostTo[room];
    for (const room of [...new Set([...ScoutProcess.neighbours(home), ...Object.keys(dug), ...asked])]) {
      const intel = Intel.of(room);
      if (!intel || intel.owner || intel.lairs > 0 || intel.sources.length === 0) continue;
      // A sister plans the squad for this room; this colony makes its part.
      if (lent.some((l) => l.room === room)) continue;
      const group = intel.npc && Intel.unsafe(room) ? intel.npc : undefined;
      const core = intel.core && intel.coreLvl === 0;
      // A Hostile player's fighters where we dig, seen lately.
      const arm = dug[room] !== undefined && intel.arm && Game.time - intel.arm.at <= Tuning.GUARD_RAID_MEMORY ? intel.arm : undefined;
      if (arm && !group) {
        // A player's raiders keep their distance, so the squad is
        // ranged guards and healers, which their close fighters do not
        // reach. And they come back: the time won is a creep's life.
        const reply = answerFor(spread(arm.n, 0, arm.r, arm.h, arm.hp ?? arm.n * 1000), room, Game.time + CREEP_LIFE_TIME, "chase", false, ["archer", "medic"]);
        const what = `${arm.n} fighting ${arm.n === 1 ? "creep" : "creeps"} of a hostile player (${arm.a} ATTACK, ${arm.r} RANGED_ATTACK, ${arm.h} HEAL parts) seen where we dig`;
        if (reply.want > 0) jobs.push({ room, want: reply.want, why: `${what} in ${room}; ${reply.text}`, mix: reply.mix, forms: reply.forms });
        else lines.push(`${room}: ${what}. No squad is sent: ${reply.why}. Harvesters stay away until they are gone.`);
        continue;
      }
      if (group) {
        // A group that has already beaten guards of ours is taken to be
        // that much stronger than it looks.
        const beaten = lostTo[room] && Game.time - lostTo[room].at < Tuning.GUARD_LOST_MEMORY ? lostTo[room].n : 0;
        const harder = 1 + Tuning.GUARD_LOST_STEP * Math.min(beaten, Tuning.GUARD_LOST_MAX);
        const seen = invaders(group);
        const reply = answerFor(beaten > 0 ? seen.map((e) => ({ ...e, attack: e.attack * harder, ranged: e.ranged * harder, heal: e.heal * harder, hits: e.hits === undefined ? undefined : e.hits * harder })) : seen, room, group.until ?? intel.danger ?? Game.time, "chase");
        const what = `${group.n} armed Invader ${group.n === 1 ? "creep" : "creeps"} (${group.attack} ATTACK, ${group.ranged} RANGED_ATTACK, ${group.heal} HEAL parts)`;
        if (reply.want > 0) jobs.push({ room, want: reply.want, why: `${what} in ${room}${beaten > 0 ? `, which has killed ${beaten} of our guards and is counted ${Math.round((harder - 1) * 100)}% stronger for it` : ""}; ${reply.text}`, mix: reply.mix, forms: reply.forms });
        else {
          // Another colony of ours nearby may have the bigger spawn.
          if (!asked.includes(room)) help[room] = Game.time;
          lines.push(`${room}: ${what}. No squad is sent: ${reply.why}. Harvesters wait at home until they are gone${asked.includes(room) ? "" : "; a colony of ours nearby may answer instead"}.`);
        }
      } else if (core) {
        jobs.push({ room, want: 1, why: `an Invader core in ${room} holds its controller`, mix: single("guard") });
      }
    }

    if (Object.keys(help).length > 0) this.colony.guardHelp = help;
    else delete this.colony.guardHelp;

    // RULE: a room of ours that cannot defend itself (a new colony with
    // no tower and a 300-energy spawn) is guarded from here. Seen live:
    // one Invader outlived nine such defenders made one after another.
    for (const ours of Object.values(Game.rooms)) {
      if (!ours.controller?.my || ours.name === home || lent.some((l) => l.room === ours.name)) continue;
      if (Game.map.getRoomLinearDistance(home, ours.name) > Tuning.EXPAND_RANGE_AGREED) continue;
      const there = RoomView.of(ours);
      if (!GuardPlan.helpless(there.towers.length, ours.energyCapacityAvailable)) continue;
      const group = GuardPlan.group(there.hostiles.filter((h) => Rules.isNpcEnemy(h.owner.username)));
      if (group.n === 0) continue;
      // A room we own is worth any squad that wins.
      const foes = there.hostiles.filter((h) => Rules.isNpcEnemy(h.owner.username)).map((h) => {
        const one = GuardPlan.group([h]);
        return { attack: one.attack, ranged: one.ranged, heal: one.heal, work: 0, hits: one.hits };
      });
      const reply = answerFor(foes, ours.name, Game.time + CREEP_LIFE_TIME, "chase", true);
      const what = `${group.n} armed Invader ${group.n === 1 ? "creep" : "creeps"} in our young colony ${ours.name}, which cannot defend itself`;
      if (reply.want > 0) jobs.push({ room: ours.name, want: reply.want, why: `${what}; ${reply.text}`, mix: reply.mix, forms: reply.forms });
      else lines.push(`${ours.name}: ${what}. No squad is sent: ${reply.why}.`);
    }
    this.state.squads = live;

    // One colony answers a room. When two of ours see the same Invader,
    // the one that already has a guard for it keeps the job; with none
    // yet, the one whose name sorts first. (Seen live: four guards from
    // two colonies for one Invader.)
    for (let i = jobs.length - 1; i >= 0; i--) {
      const room = jobs[i].room;
      if (room === home) continue;
      const mine = Object.values(Game.creeps).some((c) => c.memory.role === "guard" && c.memory.colony === home && c.memory.out === room);
      const partner = this.colony.guardShare?.[room]?.to;
      const sister = Object.keys(Memory.colonies ?? {}).find(
        (name) =>
          name !== home &&
          name !== partner &&
          (Object.values(Game.creeps).some((c) => c.memory.role === "guard" && c.memory.colony === name && c.memory.out === room) ||
            (!mine && name < home && Object.keys(Memory.colonies![name].spawn ?? {}).some((key) => key === `guard:${room}` || key.startsWith(`guard:${room}:`)))),
      );
      if (sister && !mine) {
        lines.push(`${room}: ${jobs[i].why}. Left to our colony ${sister}, which answers it.`);
        jobs.splice(i, 1);
      }
    }

    // A squad of two or more is shared with a sister colony near the
    // place, who makes part of it at her own spawn.
    const shares: NonNullable<ColonyMemory["guardShare"]> = {};
    const pooling = (this.state.poolFail as { [room: string]: number } | undefined) ?? {};
    for (const room of Object.keys(pooling)) if (Game.time - pooling[room] >= Tuning.GUARD_POOL_RETRY_TICKS) delete pooling[room];
    this.state.poolFail = pooling;
    for (const job of jobs) {
      if (!job.forms || job.want < 2) continue;
      // A boosted squad is made here, beside the labs that boost it.
      if (SQUAD_KINDS.some((kind) => job.mix[kind] > 0 && job.forms![kind].boost)) continue;
      const sister = sisterFor(job.room);
      // A sister who did not deliver her part in time is not asked
      // again for a while; this colony makes the whole squad.
      const failed = pooling[job.room];
      if (!sister || (failed !== undefined && Game.time - failed < Tuning.GUARD_POOL_RETRY_TICKS)) continue;
      const split = GuardPool.split(job.mix, job.forms, sister.capacity);
      if (SquadPlan.size(split.theirs) === 0) continue;
      const sig = `${sister.name}|${SquadPlan.words(job.mix, job.forms)}`;
      const old = this.colony.guardShare?.[job.room];
      const since = old && old.sig === sig ? old.since : Game.time;
      if (old?.go === undefined && Game.time - since > Tuning.GUARD_POOL_WAIT_TICKS) {
        pooling[job.room] = Game.time;
        this.decide(`Our colony ${sister.name} did not make her part of the squad for ${job.room} within ${Tuning.GUARD_POOL_WAIT_TICKS} ticks, so the whole squad is made here`);
        continue;
      }
      const alive = Object.values(Game.creeps).some((c) => c.memory.role === "guard" && c.memory.out === job.room);
      shares[job.room] = { to: sister.name, at: Game.time, since, go: old && old.sig === sig && alive ? old.go : undefined, want: job.want, sig, mix: split.theirs, forms: job.forms };
      job.mine = split.mine;
      job.helper = sister.name;
      job.why += `; ${SquadPlan.words(split.theirs)} of them ${SquadPlan.size(split.theirs) === 1 ? "is" : "are"} made by our colony ${sister.name}`;
    }
    if (Object.keys(shares).length > 0) this.colony.guardShare = shares;
    else delete this.colony.guardShare;
    // And the parts this colony makes of squads a sister planned.
    for (const l of lent) {
      const mix = SquadPlan.mix(l.share.mix);
      const forms = l.share.forms as SquadForms;
      for (const kind of SQUAD_KINDS) if (mix[kind] > 0 && SquadPlan.price(kind, forms[kind]) > view.room.energyCapacityAvailable) mix[kind] = 0;
      if (SquadPlan.size(mix) === 0) continue;
      jobs.push({ room: l.room, want: l.share.want, why: `our colony ${l.from} answers enemies in ${l.room} with a squad of ${l.share.want}, and this colony makes part of it`, mix, forms, lead: l.from });
    }

    // Home comes first: no guards are made while the room itself is under attack.
    // A hostile player's fighters next door raise the home room's alarm
    // by themselves, so for them "under attack" means enemies inside it.
    const quiet = this.colony.threat < 2;
    const empty = !view.hostiles.some((h) => Rules.isNpcEnemy(h.owner.username) || Conduct.isHostile(h.owner.username));
    const calmFor = (job: GuardJob): boolean => quiet || (job.mix.guard + job.mix.defender === 0 && empty);
    const able = body.length > 0 && this.stage >= 2;
    // One wish for each kind of creep in a squad.
    const keyOf = (room: string, kind: SquadKind): string => (kind === "guard" ? `guard:${room}` : `guard:${room}:${kind}`);
    const wished = new Set<string>();
    for (const job of jobs) if (able && calmFor(job)) for (const kind of SQUAD_KINDS) if ((job.mine ?? job.mix)[kind] > 0) wished.add(keyOf(job.room, kind));
    for (const key of Object.keys(ColonyStore.of(home).spawn)) {
      if (key.startsWith("guard:") && !wished.has(key)) ColonyStore.withdraw(home, key);
    }
    for (const job of jobs) {
      const calm = calmFor(job);
      if (!calm || !able) {
        lines.push(`${job.room}: ${job.why}. No guard is made ${calm ? "until the spawn can make one" : "while the home room is under attack"}.`);
        continue;
      }
      const part = job.mine ?? job.mix;
      for (const kind of SQUAD_KINDS) {
        if (part[kind] === 0) continue;
        ColonyStore.request(home, {
          key: keyOf(job.room, kind),
          role: "guard",
          kind,
          want: part[kind],
          ...(job.forms ? { max: SquadPlan.price(kind, job.forms[kind]), tough: job.forms[kind].tough, ...(job.forms[kind].order ? { order: job.forms[kind].order } : {}), ...(job.forms[kind].heal ? { heal: job.forms[kind].heal } : {}) } : {}),
          priority: Tuning.SPAWN_PRIORITY_GUARD,
          memory: { out: job.room },
          by: this.label,
          reason: job.why,
        });
      }
      lines.push(`${job.room}: ${job.why}. Wanted: ${SquadPlan.words(job.mix, job.forms, SquadPlan.full(capacity))}; they gather at home and go in together${job.helper || job.lead ? ", each colony's part leaving so that both arrive at about the same time" : ""}.`);
      if (this.state[`told:${job.room}`] !== SquadPlan.words(job.mix, job.forms, SquadPlan.full(capacity))) this.decide(`Ordered ${SquadPlan.words(job.mix, job.forms, SquadPlan.full(capacity))}: ${job.why}`);
    }
    for (const key of Object.keys(this.state)) if (key.startsWith("told:")) delete this.state[key];
    for (const job of jobs) this.state[`told:${job.room}`] = SquadPlan.words(job.mix, job.forms, SquadPlan.full(capacity));

    const guards = ColonyStore.byRole(home, "guard");
    // Nothing to guard against for a while: the guards walk home and
    // are taken apart at the spawn, which gives back part of their cost.
    if (jobs.length > 0 || guards.length === 0) delete this.state.idleSince;
    else this.state.idleSince ??= Game.time;
    const standDown = this.state.idleSince !== undefined && Game.time - (this.state.idleSince as number) >= Tuning.DEFENDERS_STAND_DOWN_TICKS && view.spawns.length > 0;
    for (const creep of guards) {
      if (creep.spawning) continue;
      if (standDown) {
        const spawn = view.spawns[0];
        if (creep.pos.roomName !== home) {
          if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
            creep.memory.task = { t: "travel", id: "", room: home, x: spawn.pos.x, y: spawn.pos.y, by: this.label, why: "nothing left to guard against, so going home" };
          }
        } else {
          delete creep.memory.task;
          if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
          else if (spawn.recycleCreep?.(creep) === OK) this.decide(`Took ${creep.name} apart at the spawn: no Invader or raider has been known next door for ${Tuning.DEFENDERS_STAND_DOWN_TICKS} ticks`);
        }
        continue;
      }
      if (creep.pos.roomName !== home && creep.pos.roomName === creep.memory.out) away[creep.name] = { room: creep.pos.roomName, life: creep.ticksToLive ?? CREEP_LIFE_TIME };
      else delete away[creep.name];
      // Out of the fight (waiting, pulled back, on the way), a fighter
      // with HEAL parts of its own mends itself.
      if (creep.hits < creep.hitsMax && creep.pos.roomName !== creep.memory.out && creep.body.some((p) => p.type === HEAL && p.hits > 0) && creep.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK)) creep.heal(creep);
      // RULE: a guard with no weapon or HEAL part left working is no
      // guard. Seen live: one wandered beside an Invader for 90 ticks
      // with its ATTACK parts gone, until it died. It goes home, unless
      // a healer of ours is by it, and is taken apart at the spawn so
      // that a whole one can be made in its place.
      const working = (c: Creep, types: BodyPartConstant[]): boolean => c.body.some((p) => p.hits > 0 && types.includes(p.type));
      if (!working(creep, [ATTACK, RANGED_ATTACK, HEAL]) && !guards.some((g) => g.name !== creep.name && g.pos.roomName === creep.pos.roomName && g.pos.getRangeTo(creep) <= 3 && working(g, [HEAL]))) {
        const spawn = view.spawns[0];
        if (creep.pos.roomName !== home) {
          if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
            creep.memory.task = { t: "travel", id: "", room: home, x: spawn?.pos.x, y: spawn?.pos.y, by: this.label, why: "no weapon left working, so going home" };
            this.decide(`${creep.name} has no weapon left working and comes home from ${creep.pos.roomName}`);
          }
        } else if (spawn) {
          delete creep.memory.task;
          if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
          else if (spawn.recycleCreep?.(creep) === OK) this.decide(`Took ${creep.name} apart at the spawn: it came home with no weapon left working`);
        }
        continue;
      }
      // A guard whose room is clear moves on to one that is not.
      if (!jobs.some((j) => j.room === creep.memory.out) && jobs.length > 0) creep.memory.out = jobs[0].room;
      const goal = creep.memory.out;
      if (!goal) continue;
      // A squad goes in together: sent one by one, each would meet the
      // whole group alone. (Seen live: a neighbour lost eleven guards
      // that way.) They wait at home until all are made; once one has
      // left, the others follow.
      const job = jobs.find((j) => j.room === goal);
      const squadWant = job?.want ?? 1;
      // Fresh from the spawn, a creep of a boosted squad goes by the
      // labs first. If they cannot do it, it goes as it is, and squads
      // are chosen without boosts for a while.
      if (creep.pos.roomName === home && !creep.memory.boosted) {
        // RULE: a creep's kind is read from its weapons first; one HEAL
        // part of its own does not make a fighter a healer. (It did:
        // a fighter with a HEAL part was looked up as a healer, found
        // no boost there and left without its boost.)
        const has = (type: BodyPartConstant): boolean => creep.body.some((p) => p.type === type);
        const kind: SquadKind = has(ATTACK) ? (has(RANGED_ATTACK) ? "guard" : "defender") : has(RANGED_ATTACK) ? "archer" : "medic";
        const form = job?.forms?.[kind];
        const need: { [compound: string]: number } = {};
        for (const [part, boost] of Object.entries(form?.boost ?? {})) {
          const parts = creep.body.filter((p) => p.type === part).length;
          if (parts > 0) need[boost.compound] = parts * LAB_BOOST_MINERAL;
        }
        const waiting = this.colony.boosts?.[creep.name];
        if (!waiting && (Object.keys(need).length === 0 || (creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.DEFENDER_BOOST_MIN_LIFE)) {
          creep.memory.boosted = true;
        } else {
          const answer = LabBoosts.boost(creep, waiting?.need ?? need);
          if (answer === "working") {
            delete creep.memory.task;
            continue;
          }
          creep.memory.boosted = true;
          if (answer === "failed") {
            this.state.boostFail = Game.time;
            this.decide(`The labs could not boost ${creep.name} for ${goal}; it goes as it is, and squads are chosen without boosts for ${Tuning.SQUAD_BOOST_RETRY_TICKS} ticks`);
          }
        }
      }
      // Nothing known there any more: no setting out for it.
      if (!job && creep.pos.roomName === home) {
        delete creep.memory.task;
        continue;
      }
      if (squadWant > 1 && creep.pos.roomName === home) {
        const pooled = job !== undefined && (job.helper !== undefined || job.lead !== undefined);
        // A squad of two colonies counts the creeps of both.
        const mates = pooled ? Object.values(Game.creeps).filter((g) => g.memory.role === "guard" && g.memory.out === goal) : guards.filter((g) => g.memory.out === goal);
        // One still at the labs is not ready.
        const ready = mates.filter((g) => !g.spawning && (g.memory.boosted || g.memory.colony !== home)).length;
        const gone = mates.some((g) => !g.spawning && g.pos.roomName !== g.memory.colony);
        const leadName = job?.lead ?? home;
        const share = pooled ? Memory.colonies?.[leadName]?.guardShare?.[goal] : undefined;
        if (share) {
          // Complete: from this tick both parts time their leaving, the
          // one with the longer way first.
          if (share.go === undefined && ready >= squadWant) share.go = Game.time;
          const far = Math.max(Game.map.getRoomLinearDistance(leadName, goal), Game.map.getRoomLinearDistance(share.to, goal));
          const wait = share.go === undefined ? !gone : Game.time < share.go + GuardPool.delay(Game.map.getRoomLinearDistance(home, goal), far);
          if (wait) {
            delete creep.memory.task;
            continue;
          }
        }
      }
      // RULE (the owner's): a squad stages and nobody goes in alone.
      // Seen live: guards walked in one after the other and died one
      // after the other. A squad of one colony acts only while it is
      // complete: it gathers at home, walks to the room before the
      // target where that is not home, and goes in when all of it
      // stands there. When it has lost a creep the rest pull back to
      // the staging room, and a late or replacement creep waits with
      // them; the enemy is weighed again meanwhile (a group that killed
      // a guard counts stronger), and they go in when the squad then
      // wanted is complete. Creeps kept waiting in the staging room
      // longer than GUARD_STAGE_WAIT_TICKS come home to wait there.
      // A squad of two colonies counts the creeps of both, and each
      // part stages in the last room of its own way there.
      if (squadWant > 1 && job) {
        const both = job.helper !== undefined || job.lead !== undefined;
        const able = (g: Creep): boolean => !g.spawning && (g.memory.boosted === true || g.memory.colony !== home || !SQUAD_KINDS.some((k) => job.forms?.[k].boost)) && working(g, [ATTACK, RANGED_ATTACK, HEAL]);
        const mates = (both ? Object.values(Game.creeps).filter((g) => g.memory.role === "guard") : guards).filter((g) => g.memory.out === goal && able(g));
        const stage = this.stageOf(home, goal);
        const stageFor = (g: Creep): string => (g.memory.colony === home || !g.memory.colony ? stage : this.stageOf(g.memory.colony, goal));
        const stages = (this.state.stages ??= {}) as { [room: string]: number };
        const complete = mates.length >= squadWant;
        if (complete) delete stages[goal];
        else stages[goal] ??= Game.time;
        const overdue = !complete && Game.time - stages[goal] > Tuning.GUARD_STAGE_WAIT_TICKS;
        const here = creep.pos.roomName;
        const waitAt = overdue ? home : stage;
        // RULE: a mate has gathered when it stands with the others, not
        // when it has stepped into the staging room. Those who stage in
        // one room close up on the first of them there. (Seen live: the
        // second of two entered the staging room 15 tiles behind, the
        // first set off that tick, went in 16 ticks ahead and fell
        // from 2,400 hits to 940 before the second was near.)
        const anchorIn = (room: string): Creep | undefined => mates.filter((g) => g.pos.roomName === room).sort((a, b) => (a.name < b.name ? -1 : 1))[0];
        const gathered = (g: Creep): boolean => {
          if (g.pos.roomName === goal) return true;
          if (g.pos.roomName !== stageFor(g)) return false;
          const anchor = anchorIn(g.pos.roomName);
          return anchor === undefined || anchor === g || g.pos.getRangeTo(anchor) <= Tuning.GUARD_GATHER_RANGE;
        };
        const forward = mates.filter(gathered).length;
        // Where this creep belongs now: in the fight, or waiting.
        const enter = complete && ((stage === home && !both) || here === goal || forward >= squadWant);
        if (!enter) {
          const to = complete ? stage : waitAt;
          if (here === to) {
            const anchor = anchorIn(here);
            if (anchor && anchor !== creep && creep.pos.getRangeTo(anchor) > Tuning.GUARD_GATHER_RANGE - 1) Mover.go(creep, anchor.pos, 1);
            else if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) Mover.go(creep, new RoomPosition(25, 25, here), 20);
            delete creep.memory.task;
          } else if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== to) {
            creep.memory.task = { t: "travel", id: "", room: to, by: this.label, why: complete ? `gathering in ${to} with the squad for ${goal}` : `the squad for ${goal} is not complete (${mates.length} of ${squadWant}), so waiting in ${to}` };
            if (here === goal) this.decide(`${creep.name} pulls back from ${goal} to ${to}: the squad is ${mates.length} of ${squadWant}, and nobody fights there alone`);
          }
          continue;
        }
        // First through the door: it waits just inside for the rest,
        // unless an enemy is already close.
        if (here === goal && mates.filter((g) => g.pos.roomName === goal).length < squadWant && !RoomView.of(creep.room).hostiles.some((h) => h.pos.getRangeTo(creep) <= 6)) {
          if (creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49) Mover.go(creep, new RoomPosition(25, 25, here), 20);
          delete creep.memory.task;
          if (!creep.room.controller?.my) Intel.observe(creep.room);
          continue;
        }
      }
      if (creep.pos.roomName !== goal) {
        if (!creep.memory.task) {
          const ctrl = Intel.of(goal)?.ctrl;
          creep.memory.task = { t: "travel", id: "", room: goal, x: ctrl?.x, y: ctrl?.y, by: this.label, why: `going to clear ${goal} of Invaders` };
        }
        continue;
      }
      this.fight(creep);
    }

    this.state.lines = lines;
    this.state.guards = guards.length;
    this.state.jobs = jobs.length;
  }

  // The room a squad for `goal` gathers in: the last one on the way
  // there, if it is quiet; home when the target is next door.
  private stageOf(home: string, goal: string): string {
    let room = home;
    for (let i = 0; i < 8; i++) {
      const next = SafeRoute.next(room, goal);
      if (!next) return home;
      if (next === goal) return room === home || !Intel.unsafe(room) ? room : home;
      room = next;
    }
    return home;
  }

  // One guard, one tick, in its room: go for the Invader creeps, then a
  // weak core; with neither left, wait there.
  private fight(creep: Creep): void {
    // Keep the notes current, so harvesters come back as soon as it is safe.
    if (!creep.room.controller?.my) Intel.observe(creep.room);
    const view = RoomView.of(creep.room);
    const parts = (c: Creep, type: BodyPartConstant): number => c.body.filter((p) => p.type === type && p.hits > 0).length;
    const enemies = view.hostiles
      .filter((h) => Rules.isNpcEnemy(h.owner.username) || (Conduct.isHostile(h.owner.username) && (parts(h, ATTACK) + parts(h, RANGED_ATTACK) + parts(h, HEAL) > 0 || (parts(h, WORK) >= 5 && parts(h, CARRY) === 0))))
      .map((h) => ({ creep: h, heal: parts(h, HEAL), range: creep.pos.getRangeTo(h) }));
    const enemy = GuardPlan.pick(enemies)?.creep;
    const core = enemy
      ? undefined
      : (view.structures.find((s) => s.structureType === STRUCTURE_INVADER_CORE && (s as StructureInvaderCore).level === 0) as StructureInvaderCore | undefined);
    const target = enemy ?? core;
    // A healer of the squad: it keeps beside the fighters and mends
    // the most hurt creep of ours in reach, itself included.
    if (parts(creep, HEAL) > 0 && parts(creep, ATTACK) + parts(creep, RANGED_ATTACK) === 0) {
      const ours = creep.room.find(FIND_MY_CREEPS) as Creep[];
      const hurt = ours.filter((c) => c.hits < c.hitsMax && creep.pos.getRangeTo(c) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
      if (hurt) {
        if (creep.pos.getRangeTo(hurt) <= 1) creep.heal(hurt);
        else creep.rangedHeal(hurt);
      }
      const fighters = ours.filter((c) => c.name !== creep.name && c.memory.role === "guard" && c.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK));
      const lead = hurt && hurt.name !== creep.name ? hurt : fighters.sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
      if (lead) {
        delete creep.memory.task;
        if (creep.pos.getRangeTo(lead) > 1) Mover.go(creep, lead, 1, { maxRooms: 1 });
      }
      return;
    }
    // The fight over, a fighter with HEAL parts of its own mends itself.
    if (!target && parts(creep, HEAL) > 0 && creep.hits < creep.hitsMax) creep.heal(creep);
    if (!target) return; // the travel task walks it to the controller, where it waits
    const range = creep.pos.getRangeTo(target);
    if (range <= 3 && parts(creep, RANGED_ATTACK) > 0) creep.rangedAttack(target);
    // A target no walk inside this room reaches: the guard stands in a
    // part of the room cut off from it. Walking straight at it leads
    // out over the border and back in, for good. The travel task takes
    // it round through the room next door (CreepRunner.wayRound).
    const task = creep.memory.task;
    if (task?.t === "travel" && task.dr !== undefined) return;
    let reach = creep.memory.reach;
    if (!reach || reach.id !== target.id || Game.time - reach.t >= Tuning.GUARD_REACH_TICKS) {
      const found = PathFinder.search(
        creep.pos,
        { pos: target.pos, range: 1 },
        { maxRooms: 1, roomCallback: (name: string) => (name === creep.pos.roomName ? (RoomCosts.of(name) ?? new PathFinder.CostMatrix()) : false) },
      );
      reach = creep.memory.reach = { id: target.id, ok: !found.incomplete, t: Game.time };
      if (!reach.ok) {
        creep.memory.task = { t: "travel", id: "", room: creep.pos.roomName, x: target.pos.x, y: target.pos.y, by: this.label, why: `no way inside ${creep.pos.roomName} leads to its target from here, so walking round through the room next door` };
        this.decide(`${creep.name} cannot reach ${target.id} at ${target.pos.x},${target.pos.y} from ${creep.pos.x},${creep.pos.y} inside ${creep.pos.roomName}; it walks round through a neighbouring room`);
      }
    }
    if (!reach.ok) return;
    delete creep.memory.task;
    // RULE: every walk of the fight is searched in this room alone.
    // Seen live: a guard came in by one of two openings in the border,
    // its target stood behind rock nearer the other one, and the game's
    // search found the short way: out over the border and in again by
    // the other opening. On the border tile that is no step at all, so
    // the guard stood still, was carried out, was sent back in by its
    // travel task, and went back and forth every tick until the
    // Invader died of age.
    if (parts(creep, ATTACK) > 0) {
      if (range <= 1) {
        creep.attack(target);
        delete creep.memory.chase;
      } else {
        // RULE: a close fighter that cannot get beside its target and
        // would die before its side's shooting kills it has lost this
        // fight. It is written down as a loss to that room: the group
        // is counted stronger, a larger squad is chosen, and the rule
        // that nobody fights alone pulls this one back to wait for it.
        // (Seen live: an Invader that only shoots kept two to three
        // tiles from a guard for 60 ticks. The guard lost 48 hit points
        // a tick, dealt 14 to 20, and never turned back.)
        // RULE: the count runs only while the target is within shooting
        // range and no nearer than when the count began. The walk up to
        // it is no chase, and neither is an enemy that comes closer.
        // (Seen live: a guard was counted as beaten 12 ticks after it
        // entered the room, one tick before it stood beside the Invader
        // and four before it killed it.)
        const chase = creep.memory.chase;
        if (!enemy || range > 3) delete creep.memory.chase;
        else if (!chase || chase.id !== enemy.id || range < (chase.r ?? range)) creep.memory.chase = { id: enemy.id, t: Game.time, h: creep.hits, r: range };
        else if (Game.time - chase.t >= Tuning.GUARD_CHASE_TICKS) {
          const ours = (creep.room.find(FIND_MY_CREEPS) as Creep[]).filter((c) => c.memory.role === "guard");
          const shots = ours.reduce((sum, c) => sum + parts(c, RANGED_ATTACK), 0) * RANGED_ATTACK_POWER;
          const mended = enemies.reduce((sum, e) => sum + e.heal, 0) * HEAL_POWER;
          const losing = (chase.h - creep.hits) / (Game.time - chase.t);
          const kill = shots > mended ? enemy.hits / (shots - mended) : Infinity;
          const live = losing > 0 ? creep.hits / losing : Infinity;
          // Only when the shooting would kill it before old age does.
          if (kill > live && live < (creep.ticksToLive ?? CREEP_LIFE_TIME)) {
            const lostTo = (this.state.lostTo ??= {}) as { [room: string]: { n: number; at: number } };
            const entry = (lostTo[creep.pos.roomName] ??= { n: 0, at: Game.time });
            entry.n++;
            entry.at = Game.time;
            this.decide(`${creep.name} cannot get beside its target in ${creep.pos.roomName} and is losing ${Math.round(losing)} hit points a tick to it: counted as a fight lost there, so a stronger squad is chosen`);
          }
          creep.memory.chase = { id: enemy.id, t: Game.time, h: creep.hits, r: range };
        }
        // A fighter with HEAL parts of its own: out of reach a heal
        // costs it nothing (in reach the game lets it strike or heal,
        // not both), so it mends itself, or a hurt creep of ours
        // beside it.
        if (parts(creep, HEAL) > 0) {
          const hurt = creep.hits < creep.hitsMax ? creep : (creep.room.find(FIND_MY_CREEPS) as Creep[]).filter((c) => c.hits < c.hitsMax && creep.pos.getRangeTo(c) <= 1).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
          if (hurt) creep.heal(hurt);
        }
        creep.moveTo(target, { reusePath: 3, range: 1, maxRooms: 1 });
      }
      return;
    }
    // Ranged only: shoot from three tiles, and step back from anything
    // that can strike in close combat before it is beside us.
    const striker = enemies
      .filter((e) => parts(e.creep, ATTACK) > 0 && e.range < Tuning.GUARD_KITE_RANGE)
      .sort((a, b) => a.range - b.range)[0]?.creep;
    if (striker) {
      const clamp = (v: number): number => Math.max(2, Math.min(47, v));
      const away = new RoomPosition(
        clamp(creep.pos.x + Math.sign(creep.pos.x - striker.pos.x || 1) * 5),
        clamp(creep.pos.y + Math.sign(creep.pos.y - striker.pos.y || 1) * 5),
        creep.pos.roomName,
      );
      creep.moveTo(away, { reusePath: 0, range: 1, maxRooms: 1 });
    } else if (range > 3) creep.moveTo(target, { reusePath: 3, range: 3, maxRooms: 1 });
  }

  override status(): string {
    const jobs = (this.state.jobs as number) ?? 0;
    const guards = (this.state.guards as number) ?? 0;
    return jobs > 0 ? `${jobs} ${jobs === 1 ? "room" : "rooms"} to clear, ${guards} guards` : guards > 0 ? `${guards} guards standing by` : "rooms next door are clear";
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Clears the game's Invader creeps and weak Invader cores out of neighbouring rooms with sources, and answers raiders of a player who has attacked us in rooms where we dig. Never fires on a Neutral player, an ally or a league partner.",
      ...(lines.length > 0 ? lines : ["No Invaders or raiders are known in the rooms next door."]),
    ];
  }
}
