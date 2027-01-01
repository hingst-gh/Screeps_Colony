import { SpawnLedger } from "../colony/SpawnLedger";
import { ColonyStore } from "../colony/ColonyStore";
import { BLOCK, SafeModeBlock } from "./SafeModeBlock";
import { Tuning } from "../config/Tuning";
import { Process } from "../kernel/Process";
import { Parking } from "../layout/Parking";
import { Intel } from "../world/Intel";
import { Arsenal, SiegeBody, Tier } from "./Arsenal";
import { Attrition } from "./Attrition";
import { Drain } from "./Drain";
import { Entry, EntryScore, SiegeMap } from "./EntryScore";
import { FormUp } from "./FormUp";
import { Hold } from "./Hold";
import { NukeChoice } from "./NukeChoice";
import { Raid } from "./Raid";
import { SiegeAdapter } from "./SiegeAdapter";
import { SiegeBoosts } from "./SiegeBoosts";
import { SiegeFacts, SiegeScan } from "./SiegeScan";
import { SiegeSim } from "./SiegeSim";
import { SiegeTargets } from "./SiegeTargets";
import { SquadBrain, SquadPlan, WayIn } from "./SquadBrain";

type Op = SiegeOpMemory;
const KINDS = [
  ["w", "siegeWrecker"],
  ["h", "siegeHealer"],
  ["r", "siegeRanged"],
] as const;

// Carries out the sieges the owner has named (docs/guide/siege-plan.md).
// It exists only while the siege list has a room on it, and does nothing
// for a room until the owner names it. For each target it goes through:
//
//   scout   look at the room
//   wait    not possible or not affordable now; look again later
//   gather  make the squad from spare spawn time and spare energy
//   march   walk to the room before the target and meet there
//   fight   go in as one group, steered by SquadBrain
//   leave   walk home and be taken apart at the spawn
//
// The economy comes first throughout: siege creeps are wished for below
// every other wish, and only while the home room's storage holds its
// defence reserve and more.
export class SiegeProcess extends Process {
  static readonly TYPE = "siege";

  // Decides, from what the scout saw, whether to go and with what.
  // Pure: used by the process and by tests.
  static decide(facts: SiegeFacts, energyCapacity: number, workingTicks: number, spawns = 1, tier: Tier = 0, moreRanged = 0): { go: boolean; why: string; squad?: Op["squad"]; cost?: number; best?: Entry; alternative?: Entry; shoot?: boolean } {
    const front = SiegeProcess.decideFront(facts, energyCapacity, workingTicks, spawns, tier, moreRanged);
    // Where defenders strike at the wall harder than the squad can heal,
    // the wall is shot down from out of their reach instead.
    if (front.go || facts.safeMode > 0 || (facts.map.melee ?? 0) <= 0) return front;
    const shot = SiegeProcess.decideShoot(facts, energyCapacity, workingTicks, spawns, tier);
    return shot.go ? shot : { ...front, why: `${front.why}. Shooting the wall from a distance: ${shot.why}` };
  }

  // The same question for a squad with no wreckers: ranged fighters stand
  // two or three tiles from the wall, where a fighter in a rampart cannot
  // strike, and shoot it down. Slow (a fifth of a wrecker's work a part),
  // so only for walls it can finish within one squad's life.
  static decideShoot(facts: SiegeFacts, energyCapacity: number, workingTicks: number, spawns = 1, tier: Tier = 0): { go: boolean; why: string; squad?: Op["squad"]; cost?: number; best?: Entry; alternative?: Entry; shoot?: boolean } {
    const arsenal = Arsenal.of(energyCapacity, tier);
    const each = Arsenal.shooting(arsenal.ranged, tier);
    const mend = Arsenal.healing(arsenal.healer, tier);
    if (each <= 0 || mend <= 0) return { go: false, why: "no ranged fighter or healer can be made" };
    // Played in the simulator, a squad filing through the gap under
    // tower fire was turned back each time. Until that works, only where
    // no tower fires (none, or drained first).
    if (facts.map.towers.length > 0) return { go: false, why: "its towers would fire on the squad as it files through the gap; they must be emptied first" };
    const entry = EntryScore.choose(EntryScore.entries(facts.map, arsenal, workingTicks)).best;
    if (!entry) return { go: false, why: "no wall or vital building can be reached from the room's edge" };
    // The number of fighters decides which tiles they need, so it is
    // tried from few to many.
    let why = "nothing can be shot at from ground out of the defenders' reach";
    for (let r = 2; r <= Tuning.SIEGE_SHOOT_MAX; r++) {
      const all = EntryScore.shootTotal(facts.map, entry.front, r);
      if (!all) continue;
      if (all.hits > each * r * workingTicks * Tuning.SIEGE_SHOOT_SHARE) {
        why = `${all.hits} hits of wall (a gap wide enough to walk through out of reach) are more than ${r} ranged fighters shoot down in time`;
        continue;
      }
      // Tower fire there and the defenders' shots, with the usual margin
      // and one healer to spare.
      const taken = Arsenal.taken(all.damage + (facts.map.shots ?? 0), arsenal.ranged, tier);
      const h = Math.max(1, Math.ceil((taken * Tuning.SIEGE_HEAL_MARGIN) / mend)) + 1;
      if (h > all.first.support.length + 2) return { go: false, why: `the ${Math.round(taken)} damage a tick there needs ${h} healers, more than fit beside the fighters` };
      const squad = { w: 0, h, r };
      const parts = h * Arsenal.parts_(arsenal.healer).length + r * Arsenal.parts_(arsenal.ranged).length;
      const making = SiegeProcess.making(parts, spawns);
      if (making > CREEP_LIFE_TIME - workingTicks + Tuning.SIEGE_GATHER_SPARE) return { go: false, why: `the squad of ${h + r} takes about ${making} ticks to make from the ${Math.round(spawns * 10) / 10} spawn(s) of time the room's own crews leave free` };
      // Played from a few tiles further out, as it will walk up.
      const way = all.first;
      const first = way.stand[0];
      const start = { x: Math.max(2, Math.min(47, first.x + 3 * Math.sign(first.x - way.target.x))), y: Math.max(2, Math.min(47, first.y + 3 * Math.sign(first.y - way.target.y))) };
      const plan: SquadPlan = { ways: [{ wall: way.target.x * 50 + way.target.y, stand: way.stand, support: way.support }], retreat: start, minHealers: 1, shoot: true };
      const ours = SiegeSim.squad(arsenal, { wreckers: 0, healers: h, ranged: r }, start);
      const battle = { units: [...ours, ...(facts.defenders ?? []).map((u) => ({ ...u }))], towers: facts.map.towers.map((t) => ({ side: 0 as const, x: t.x, y: t.y })), ramparts: Object.fromEntries(facts.map.barriers.map((b) => [b.x * 50 + b.y, { side: 0 as const, hits: b.hits }])) };
      const played = SiegeSim.play(battle, plan, SiegeSim.defender(), 200);
      if (played.outcome.left[1] < ours.length || played.state.retreating) return { go: false, why: `played ahead, the squad ${played.state.retreating ? `withdrew (${played.state.retreating})` : "lost creeps"}` };
      const cost = h * Arsenal.cost(arsenal.healer) + r * Arsenal.cost(arsenal.ranged);
      const ticks = Math.ceil(all.hits / (each * r));
      return { go: true, why: `shot down from out of the defenders' reach, ${all.walls} wall tile(s) starting at ${way.target.x},${way.target.y}: ${r} ranged, ${h} healers; about ${ticks} ticks`, squad, cost, best: entry, shoot: true };
    }
    return { go: false, why };
  }

  static decideFront(facts: SiegeFacts, energyCapacity: number, workingTicks: number, spawns = 1, tier: Tier = 0, moreRanged = 0): { go: boolean; why: string; squad?: Op["squad"]; cost?: number; best?: Entry; alternative?: Entry } {
    if (facts.safeMode > 0) return { go: false, why: `safe mode runs there for ${facts.safeMode} more ticks` };
    const arsenal = Arsenal.of(energyCapacity, tier);
    // The cheapest wall that a squad can also walk to: from the border
    // it would come over where that is known, else from any. (A
    // practice room has its north entrance in a pocket closed by three
    // ramparts. The planner chose a cheaper wall in the far corner,
    // which cannot be walked to from that pocket, and the squad stood
    // in it for 700 ticks beside the ramparts it could have broken.)
    let offered = EntryScore.entries(facts.map, arsenal, workingTicks);
    let unwalked: string | undefined;
    for (let i = 0; i < Tuning.SIEGE_APPROACH_CHOICES && offered[0]?.sizing.ok; i++) {
      const walks = SiegeProcess.approach(facts.map, arsenal, offered[0].sizing.healers + 1, offered[0]);
      const sides = Object.values(walks);
      // From its own border the wall must be reachable on foot. The
      // walk itself is judged from any border here and from the squad's
      // own further down, where a border's door is dropped: asking for
      // both at this point changed which wall a practice siege was
      // planned for, and it sent bare bodies where boosted ones had won.
      const reach = facts.from === undefined || facts.from in walks;
      if (reach && (sides.length === 0 || sides.some((why) => why === undefined))) break;
      unwalked ??= !reach ? `the wall at ${offered[0].x},${offered[0].y} cannot be walked to from the border the squad would come over` : sides[0];
      offered = offered.slice(1);
    }
    if (unwalked && !offered[0]?.sizing.ok) {
      // And why the nearest wall that can be walked to is no way in.
      const from = facts.from;
      const near = from === undefined ? undefined : offered.slice(0, 10).find((e) => from in EntryScore.doors(facts.map, e.stand));
      return { go: false, why: `not possible with bodies of ${energyCapacity} energy${tier > 0 ? ` and boosts of tier ${tier}` : ""}: ${unwalked}${near ? `; the wall at ${near.x},${near.y} can be, but ${near.sizing.reasons.join("; ")}` : ""}` };
    }
    const { best, alternative } = EntryScore.choose(offered);
    if (!best) return { go: false, why: "no wall or vital building can be reached from the room's edge" };
    if (!best.sizing.ok) return { go: false, why: `not possible with bodies of ${energyCapacity} energy${tier > 0 ? ` and boosts of tier ${tier}` : ""}: ${best.sizing.reasons.join("; ")}` };
    const s = best.sizing;
    if (s.waves > Tuning.SIEGE_BUDGET_SQUADS) return { go: false, why: `the wall would take ${s.waves} waves, more than the ${Tuning.SIEGE_BUDGET_SQUADS} a siege may cost` };
    // One spare healer goes with the squad.
    const squad = { w: s.wreckers, h: s.healers + 1, r: Math.min(Math.max(s.ranged, Tuning.SIEGE_MAX_RANGED), s.ranged + moreRanged) };
    // And more for the walk on from that wall, where a boosted squad
    // goes on under working towers. The healers are counted for
    // standing at a wall, three creeps side by side. Walking on, the
    // squad is a file six tiles long: in fourteen practice runs the
    // struck creep had one healer beside it at best, defenders the scout
    // never saw came out to meet it, and with three healers it took one
    // room in fourteen tries.
    if (tier > 0 && SiegeProcess.walksOn(facts.map, arsenal, best)) squad.h = Math.min(Tuning.SIEGE_MAX_HEALERS, squad.h + Tuning.SIEGE_WALK_SPARE_HEALERS);
    // The squad leaves together, so the first creep made waits for the
    // last. With too few spawns it would be old before the walk begins.
    const parts = squad.w * Arsenal.parts_(arsenal.wrecker).length + squad.h * Arsenal.parts_(arsenal.healer).length + squad.r * Arsenal.parts_(arsenal.ranged).length;
    const making = SiegeProcess.making(parts, spawns);
    if (making > CREEP_LIFE_TIME - workingTicks + Tuning.SIEGE_GATHER_SPARE) return { go: false, why: `the squad of ${squad.w + squad.h + squad.r} takes about ${making} ticks to make from the ${Math.round(spawns * 10) / 10} spawn(s) of time the room's own crews leave free; its first creep would be too old to fight` };
    // The last check: play it against a defender who fires every tick.
    const plan = SiegeProcess.plan(best, alternative, best.front);
    const start = { x: Math.max(1, Math.min(48, best.front.x)), y: Math.max(1, Math.min(48, best.front.y)) };
    const ours = SiegeSim.squad(arsenal, { wreckers: squad.w, healers: squad.h, ranged: squad.r }, start);
    // The defenders the scout saw fight in the play as well.
    const battle = { units: [...ours, ...(facts.defenders ?? []).map((u) => ({ ...u }))], towers: facts.map.towers.map((t) => ({ side: 0 as const, x: t.x, y: t.y })), ramparts: Object.fromEntries(facts.map.barriers.map((b) => [b.x * 50 + b.y, { side: 0 as const, hits: Math.min(b.hits, 50_000) }])) };
    const played = SiegeSim.play(battle, plan, SiegeSim.defender(), 200);
    if (played.outcome.left[1] < ours.length || played.state.retreating) return { go: false, why: `played ahead, the squad ${played.state.retreating ? `withdrew (${played.state.retreating})` : "lost creeps"}` };
    // And the way on from there. A squad that breaks this wall and then
    // cannot walk to the next thing to break has spent its energy on one
    // wall (seen in practice matches: 54,000 a try).
    const on = SiegeProcess.wayOn(facts.map, arsenal, squad, best);
    if (on) return { go: false, why: `the wall at ${best.x},${best.y} can be broken, but not what lies behind it: ${on}` };
    const cost = squad.w * Arsenal.cost(arsenal.wrecker) + squad.h * Arsenal.cost(arsenal.healer) + squad.r * Arsenal.cost(arsenal.ranged);
    return { go: true, why: `wall at ${best.x},${best.y}: ${squad.w} wreckers, ${squad.h} healers, ${squad.r} ranged; about ${s.ticks} ticks`, squad, cost, best, alternative };
  }

  // What an ally's creeps in the room lack, for us to bring on top of a
  // squad that stands alone: a ranged fighter if they have none (cheap
  // creeps in a gap stop a squad that cannot shoot), and healers if the
  // towers do more to their foremost creep than all their healing mends.
  static lacks(guests: { x: number; y: number; heal: number; ranged: number }[], map: SiegeMap, healerPower: number): { h: number; r: number; why: string } {
    if (guests.length === 0) return { h: 0, r: 0, why: "" };
    const why: string[] = [];
    const r = guests.some((g) => g.ranged > 0) ? 0 : 1;
    if (r > 0) why.push("has no ranged fighter there");
    const mended = guests.reduce((sum, g) => sum + g.heal * Arsenal.HEAL, 0);
    const taken = Math.max(...guests.map((g) => EntryScore.damageAt(map, g)));
    const h = taken > mended && healerPower > 0 ? Math.min(Tuning.SIEGE_ALLY_EXTRA_HEALERS, Math.ceil((taken - mended) / healerPower)) : 0;
    if (h > 0) why.push(`heals ${mended} a tick under ${taken} of tower fire`);
    return { h, r, why: why.join(" and ") };
  }

  static plan(best: Entry, alternative: Entry | undefined, retreat: { x: number; y: number }): SquadPlan {
    const way = (e: Entry): WayIn => ({ wall: e.x * 50 + e.y, stand: e.stand, support: e.support });
    return { ways: alternative ? [way(best), way(alternative)] : [way(best)], retreat, minHealers: 1 };
  }

  private get ops(): { [room: string]: Op } {
    const memory = (Memory.siege ??= { targets: {} });
    return (memory.ops ??= {});
  }

  private squadOf(room: string): Creep[] {
    return Object.values(Game.creeps).filter((c) => c.memory.siege === room && !c.spawning);
  }

  private set(room: string, op: Op, state: Op["state"], why: string): void {
    if (op.state !== state || op.why !== why) this.decide(`${room}: ${state}, ${why}`);
    if (op.state !== state) op.since = Game.time;
    // Leaving the gathering, for the march or for good, lets the labs go.
    if (op.state === "gather" && state !== "gather" && op.prep) {
      if (op.home) SiegeBoosts.service.release?.(op.home);
      delete op.prep;
    }
    op.state = state;
    op.why = why;
  }

  private tell(room: string, op: Op, text: string): void {
    if (op.told === text) return;
    op.told = text;
    Game.notify(`Siege of ${room}: ${text}`);
  }

  run(): void {
    const targets = SiegeTargets.all();
    const ops = this.ops;
    for (const room of Object.keys(ops)) {
      const no = targets[room] ? SiegeTargets.refusal(room) : "it was taken off the siege list";
      if (no && ops[room].state !== "leave") {
        if (targets[room]) this.tell(room, ops[room], `called off. ${no}`);
        this.set(room, ops[room], "leave", no);
      }
    }
    for (const room of Object.keys(targets)) {
      if (SiegeTargets.refusal(room)) continue;
      ops[room] ??= { state: "scout", since: Game.time, why: "named by the owner", spent: 0, seen: [] };
    }
    let busy = false;
    for (const room of Object.keys(ops)) {
      this.guarded(room, ops[room]);
      if (!ops[room]) continue;
      if (ops[room].state === "leave" && this.squadOf(room).length === 0 && !targets[room]) delete ops[room];
      else busy = true;
    }
    if (!busy) {
      delete Memory.siege?.ops;
      if (Memory.siege && Object.keys(Memory.siege.targets).length === 0) delete Memory.siege;
      this.sleep(Tuning.SIEGE_RESCORE_TICKS);
    } else if (Object.keys(ops).every((room) => ops[room].state === "wait" || (ops[room].state === "leave" && this.squadOf(room).length === 0))) {
      this.sleep(Tuning.SIEGE_RESCORE_TICKS);
    }
  }

  // None of this code has run in the live game yet. An error in it must
  // not leave a squad standing in somebody's room with no orders: after
  // a few failed ticks in a row the siege is ended in the simplest way
  // there is, which shares no code with the steps that may have failed.
  private guarded(room: string, op: Op): void {
    if ((op.faults ?? 0) >= Tuning.SIEGE_FAULT_LIMIT) return this.bail(room, op);
    try {
      this.runOp(room, op);
      op.faults = 0;
    } catch (error) {
      op.faults = (op.faults ?? 0) + 1;
      const what = error instanceof Error ? `${error.message}${error.stack ? ` (${error.stack.split("\n")[1]?.trim() ?? ""})` : ""}` : String(error);
      this.decide(`${room}: error in the step "${op.state}": ${what}`);
      if (op.faults < Tuning.SIEGE_FAULT_LIMIT) return;
      Game.notify(`Siege of ${room}: stopped by an error in the siege code during "${op.state}": ${what}. Its ${this.squadOf(room).length} creep(s) are called home and the room is off the siege list. Nothing else in the colony is affected.`);
      if (Memory.siege) delete Memory.siege.targets[room];
      op.state = "leave";
      op.why = "stopped by an error in the siege code";
      this.bail(room, op);
    }
  }

  // Home and into the spawn, by the plainest means: walk, then recycle.
  private bail(room: string, op: Op): void {
    const home = op.home;
    const squad = this.squadOf(room);
    if (home) for (const k of ["w", "h", "r", "scout", "probe", "bounce", "raid", "block"]) ColonyStore.withdraw(home, `siege:${room}:${k}`);
    const spawn = home ? Object.values(Game.spawns).find((sp) => sp.pos.roomName === home) : undefined;
    for (const c of squad) {
      if (!home || !spawn) c.suicide(); // nowhere to go: better gone than standing in somebody's room
      else if (c.pos.roomName !== home) c.memory.task = { t: "travel", id: "", room: home, by: this.label, why: `the siege of ${room} was stopped by an error` };
      else {
        delete c.memory.task;
        if (spawn.recycleCreep(c) === ERR_NOT_IN_RANGE) c.moveTo(spawn, { reusePath: 10, range: 1 });
      }
    }
    if (squad.length === 0) delete this.ops[room];
  }

  // The colony that makes the squad: the strongest one near enough.
  private homeFor(room: string): string | undefined {
    let best: Room | undefined;
    for (const r of Object.values(Game.rooms)) {
      if (!r.controller?.my || Game.map.getRoomLinearDistance(r.name, room) > Tuning.SIEGE_MAX_ROOMS) continue;
      if (!best || r.energyCapacityAvailable > best.energyCapacityAvailable) best = r;
    }
    return best?.name;
  }

  // Spare capacity: the home room is calm and its storage holds the
  // defence reserve and more. Without storage there is nothing spare.
  private spare(home: string): string | undefined {
    const room = Game.rooms[home];
    if (!room?.controller?.my) return `${home} is not ours`;
    if (ColonyStore.of(home).threat >= 2) return `${home} is under attack`;
    const stored = room.storage?.store.getUsedCapacity(RESOURCE_ENERGY) ?? 0;
    const need = (Tuning.DEFENCE_RESERVE[room.controller.level] ?? 0) + Tuning.SIEGE_SPARE_ENERGY;
    return stored >= need ? undefined : `${home} stores ${stored} energy; a siege is fed only above ${need}`;
  }

  // Ready to leave: an unboosted squad's creep always is; a boosted
  // squad's creep once the labs are done with it.
  private fit(op: Op, creep: Creep): boolean {
    return !op.tier || creep.memory.boosted === true;
  }

  // Tells the labs what the whole boosted squad will need, as soon as it
  // is decided, and says whether the creeps may go to them yet.
  //
  // WHY: asked creep by creep, the labs were loaded one compound at a
  // time when the first creep stood waiting. In a practice match one of
  // five compounds reached the creeps in 300 ticks, the labs gave the
  // first creep up, and a squad that could have won never left home.
  //
  // RULE: the need is told when gathering starts and again before the
  // labs' hold runs out. No creep goes to the labs before everything
  // stands in them, or before SIEGE_LABS_WAIT ticks have passed: after
  // that the old way is tried, so that labs which never report ready
  // cannot hold a squad at home for good.
  private labsSet(op: Op, home: string): boolean {
    const service = SiegeBoosts.service;
    if (!op.tier || !service.prepare || !service.prepared || !op.squad) return true;
    const since = op.prep?.since ?? Game.time;
    if (!op.prep || Game.time - op.prep.at >= Tuning.SIEGE_LABS_RENEW) {
      const arsenal = Arsenal.of(Game.rooms[home]?.energyCapacityAvailable ?? 0, op.tier as Tier);
      const held = service.prepare(home, SiegeBoosts.forSquad(arsenal, op.squad).compounds, Game.time + Tuning.SIEGE_LABS_RENEW + 100);
      op.prep = { since, at: Game.time, held };
    }
    return !op.prep.held || service.prepared(home) || Game.time - since >= Tuning.SIEGE_LABS_WAIT;
  }

  // Sends each creep of a boosted squad that stands at home through the
  // labs. Returns the reason when one cannot be boosted: such a creep
  // was sized to live on boosts and must not go.
  private boostAll(op: Op, home: string, creeps: Creep[]): string | undefined {
    if (!op.tier) return undefined;
    const arsenal = Arsenal.of(Game.rooms[home]?.energyCapacityAvailable ?? 0, op.tier as Tier);
    for (const c of creeps) {
      if (c.memory.boosted || c.pos.roomName !== home) continue;
      const body = c.body.some((p) => p.type === WORK) ? arsenal.wrecker : c.body.some((p) => p.type === RANGED_ATTACK) ? arsenal.ranged : arsenal.healer;
      const answer = SiegeBoosts.service.boost(c, SiegeBoosts.forBody(body, op.tier as Tier));
      if (answer === "done") {
        c.memory.boosted = true;
        delete c.memory.task;
      } else if (answer === "failed") return `the labs of ${home} could not boost ${c.name}`;
      else delete c.memory.task; // the labs steer it
    }
    return undefined;
  }

  // Where a squad waits at home while it is made: open ground clear of
  // every building, source and the controller. It used to wait round the
  // spawn. Seen in self-play: ten creeps stood between the spawn and the
  // storage, the haulers could not get through, the extensions ran
  // empty and the room made nothing for 400 ticks, the squad's own last
  // creep included. A siege may not cost the room its work.
  private static waiting = new Map<string, { at: number; spot?: { x: number; y: number } }>();
  static waitingSpot(home: string): { x: number; y: number } | undefined {
    const kept = SiegeProcess.waiting.get(home);
    if (kept && Game.time - kept.at < Tuning.SIEGE_WAIT_SPOT_TICKS) return kept.spot;
    const room = Game.rooms[home];
    const anchor = Object.values(Game.spawns).find((s) => s.pos.roomName === home);
    let spot: { x: number; y: number } | undefined;
    if (room && anchor) {
      const terrain = room.getTerrain();
      const built = new Set<number>();
      const busy: Array<{ x: number; y: number }> = [...room.find(FIND_SOURCES).map((s) => s.pos)];
      if (room.controller) busy.push(room.controller.pos);
      for (const s of room.find(FIND_STRUCTURES)) {
        if (s.structureType === STRUCTURE_RAMPART) continue;
        built.add(s.pos.x * 50 + s.pos.y);
        // Roads only make a tile unfit to stand on; the rest is kept clear of.
        if (s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_WALL) busy.push(s.pos);
      }
      spot = Parking.spot(anchor.pos, busy, (x, y) => x > 0 && x < 49 && y > 0 && y < 49 && terrain.get(x, y) !== TERRAIN_MASK_WALL && !built.has(x * 50 + y));
    }
    SiegeProcess.waiting.set(home, { at: Game.time, spot });
    return spot;
  }

  private spawnIn(room: string): StructureSpawn | undefined {
    return Object.values(Game.spawns).find((s) => s.pos.roomName === room);
  }

  // Ticks a squad needs from home to the target: by the rooms on the
  // real way there, which walls and other players' rooms can make much
  // longer than the straight line, and never less than the scout was
  // seen to take, with a margin for swamp under heavier bodies.
  private routes = new Map<string, { rooms: number; at: number }>();
  private travelTicks(home: string, room: string): number {
    const key = `${home}>${room}`;
    let hit = this.routes.get(key);
    if (!hit || Game.time - hit.at > 500) {
      const linear = Game.map.getRoomLinearDistance(home, room);
      const route = home === room ? [] : Game.map.findRoute(home, room);
      hit = { rooms: Array.isArray(route) ? Math.max(route.length, linear) : linear, at: Game.time };
      this.routes.set(key, hit);
    }
    const walked = Memory.siege?.ops?.[room]?.walk ?? 0;
    return Math.max((hit.rooms + 1) * Tuning.SIEGE_TICKS_PER_ROOM, Math.ceil(walked * Tuning.SIEGE_WALK_MARGIN));
  }

  // The spawn time of `home` nothing else asks for, in spawns: its
  // spawns less the share of a spawn every standing wish but the siege's
  // needs to stay filled for good. A siege is made below every other
  // wish (the owner's rule: no cost to the room's work or income), so
  // this, not the number of spawns, says how long a squad takes. A squad
  // sized on all three spawns of a room whose crews keep two busy stood
  // one creep short until it aged (self-play, 60,000 energy a time).
  static freeSpawns(home: string): number {
    const room = Game.rooms[home];
    const count = Object.values(Game.spawns).filter((sp) => sp.pos.roomName === home).length;
    if (!room || count === 0) return 0;
    const others = Object.values(ColonyStore.of(home).spawn).filter((w) => w.role !== "siege");
    const busy = Object.values(SpawnLedger.planned(others, room.energyCapacityAvailable)).reduce((a, b) => a + b, 0);
    return Math.max(0, count - busy);
  }

  // Ticks to make a squad of `parts` body parts from `free` spawns of
  // spare time (see freeSpawns): the longer of the old rule of thumb,
  // every spawn with a quarter lost, and the measured spare time with a
  // little lost to refilling.
  static making(parts: number, free: number): number {
    const all = Math.max(1, Math.ceil(free));
    const ticks = parts * CREEP_SPAWN_TIME;
    return Math.ceil(Math.max((ticks * Tuning.SIEGE_GATHER_SLACK) / all, (ticks * Tuning.SIEGE_SPARE_SLACK) / Math.max(0.05, free)));
  }

  private wishes(room: string, op: Op, on: boolean): void {
    const home = op.home;
    if (!home) return;
    for (const [slot, kind] of KINDS) {
      const key = `siege:${room}:${slot}`;
      const want = op.squad?.[slot] ?? 0;
      if (!on || want === 0) {
        ColonyStore.withdraw(home, key);
        continue;
      }
      ColonyStore.request(home, {
        key,
        role: "siege",
        kind: `${kind}${op.tier ? op.tier : ""}` as SiegeBodyKind,
        want,
        priority: Tuning.SIEGE_SPAWN_PRIORITY,
        fullOnly: true,
        // Replaced early enough that the new creep overlaps the old.
        lead: this.travelTicks(home, room) + 150 + Tuning.SIEGE_OVERLAP_TICKS,
        memory: { siege: room },
        by: this.label,
        reason: `siege of ${room}, named by the owner`,
      });
    }
  }

  private count(op: Op, squad: Creep[]): void {
    for (const c of squad) {
      if (op.seen.includes(c.name)) continue;
      op.seen.push(c.name);
      if (op.seen.length > 60) op.seen.shift();
      op.spent += c.body.reduce((sum, p) => sum + BODYPART_COST[p.type], 0);
    }
  }

  // A creep that finds the door of the meeting room shut by its own mates
  // is carried back and forth over the border. Seen in self-play: a squad
  // pulling back stopped on the first tiles inside, the last two changed
  // rooms for 900 ticks, and the squad never counted as met. A creep seen
  // on the meeting room's border tile twice within a few ticks is such a
  // creep (one that just walks in is there once), and the mates resting
  // near it walk on into the room.
  private static atDoor = new Map<string, number>();
  static clearDoor(creeps: Creep[], stage: string): void {
    const depth = (c: Creep): number => Math.min(c.pos.x, 49 - c.pos.x, c.pos.y, 49 - c.pos.y);
    const shut: Creep[] = [];
    for (const c of creeps) {
      if (c.pos.roomName !== stage || depth(c) !== 0) continue;
      const last = SiegeProcess.atDoor.get(c.name);
      if (last !== undefined && Game.time - last >= 2 && Game.time - last <= Tuning.SIEGE_DOOR_TICKS) shut.push(c);
      SiegeProcess.atDoor.set(c.name, Game.time);
    }
    if (SiegeProcess.atDoor.size > 200) SiegeProcess.atDoor.clear();
    if (shut.length === 0) return;
    for (const c of creeps) {
      if (c.pos.roomName !== stage || c.memory.task || depth(c) === 0 || depth(c) >= Tuning.SIEGE_MEET_DEPTH) continue;
      if (shut.some((m) => Math.max(Math.abs(m.pos.x - c.pos.x), Math.abs(m.pos.y - c.pos.y)) <= Tuning.SIEGE_MEET_DEPTH)) c.moveTo(new RoomPosition(25, 25, stage), { range: 24 - Tuning.SIEGE_MEET_DEPTH, maxRooms: 1, reusePath: 3 });
    }
  }

  private send(creep: Creep, room: string, why: string, door?: { x: number; y: number }): void {
    if (creep.pos.roomName === room && creep.pos.x > 0 && creep.pos.x < 49 && creep.pos.y > 0 && creep.pos.y < 49) return;
    if (creep.memory.task?.t === "travel" && creep.memory.task.room === room) return;
    creep.memory.task = { t: "travel", id: "", room, by: this.label, why, ...(door ? { x: door.x, y: door.y } : {}) };
  }

  private runOp(room: string, op: Op): void {
    const home = (op.home ??= this.homeFor(room));
    const all = this.squadOf(room);
    // Bouncers and probes of a war of attrition are not part of a squad.
    const bouncers = all.filter((c) => /:(bounce|probe)$/.test(c.memory.req ?? ""));
    const fighters = all.filter((c) => c.body.length > 1 && !bouncers.includes(c) && !/:(raid|block)$/.test(c.memory.req ?? ""));
    this.count(op, [...fighters, ...bouncers, ...all.filter((c) => /:(raid|block)$/.test(c.memory.req ?? ""))]);
    const seen = Game.rooms[room];
    if (seen && !seen.controller?.my) Intel.observe(seen);
    // Who owns the room is only certain once it is seen: an ally's or
    // league member's room is dropped here, before anything is planned.
    const friend = seen ? SiegeTargets.refusal(room) : undefined;
    if (friend && op.state !== "leave") {
      this.tell(room, op, `called off. ${friend}`);
      this.set(room, op, "leave", friend);
    }

    // A nuke of ours on its way there (the owner's command, NukeChoice).
    // The squad is timed to walk in right after it lands, and nobody is
    // in the room when it does: a nuke kills every creep. A joint siege
    // with a start tick agreed with an ally is timed the same way.
    const target = SiegeTargets.all()[room];
    if (target?.nuke && Game.time > target.nuke.at + 1) delete target.nuke;
    if (target?.start !== undefined && Game.time > target.start) delete target.start;
    const nuke = target?.nuke;
    const timed = Math.max(nuke?.at ?? 0, target?.start ?? 0);
    if (timed > 0 && op.state !== "leave") {
      const left = timed - Game.time;
      const lead = Tuning.SIEGE_NUKE_LEAD_TICKS + this.travelTicks(home ?? room, room);
      const what = nuke && nuke.at === timed ? `our nuke lands there at tick ${nuke.at}` : `the joint siege${target?.ally ? ` with ${target.ally}` : ""} starts at tick ${timed}`;
      if (left > lead && (op.state === "scout" || op.state === "wait")) {
        this.set(room, op, "wait", `${what}; the squad is made in time to walk in then`);
        op.retry = timed - lead;
        return;
      }
      // Until then the squad waits next door, whatever the state.
      if (left >= 0 && (op.state === "fight" || op.state === "march")) return this.holdOut(room, op, home, all, `${what}: waiting next door`);
    }
    // Anybody's nuke seen in flight there, an ally's included: every
    // creep of ours is out of the room when it lands, and goes back in
    // afterwards.
    if (seen) {
      const flying = seen.find(FIND_NUKES);
      if (flying.length > 0) op.incoming = flying.map((n) => Game.time + n.timeToLand).sort((a, b) => a - b);
      else delete op.incoming;
    }
    if (op.incoming) op.incoming = op.incoming.filter((t) => t + 1 >= Game.time);
    const next = op.incoming?.[0];
    if (next !== undefined && next - Game.time <= Tuning.SIEGE_NUKE_CLEAR_TICKS && (op.state === "fight" || op.state === "march" || op.state === "attrit" || op.state === "scout")) {
      this.tell(room, op, `a nuke lands there at tick ${next}. Our creeps wait next door until it has.`);
      return this.holdOut(room, op, home, all, `a nuke lands in ${room} at tick ${next}: waiting next door`);
    }

    // Breaking a room's towers and spawns ends the goals "threat" and
    // "ally", and is the first part of "claim". "outposts" is a raid.
    if (!home) {
      this.set(room, op, "wait", `no room of ours within ${Tuning.SIEGE_MAX_ROOMS} rooms`);
      op.retry = Game.time + Tuning.SIEGE_RETRY_TICKS;
      return;
    }

    const raiders = all.filter((c) => /:raid$/.test(c.memory.req ?? ""));
    if ((SiegeTargets.all()[room]?.goal === "outposts" && op.state !== "leave" && op.state !== "wait") || (op.mode === "raid" && op.state === "raid")) return this.raid(room, op, home, raiders, all);
    if (op.state === "hold") return this.hold(room, op, home, raiders);
    if (op.state === "attrit") return this.attrit(room, op, home, bouncers);
    if (op.attr) {
      ColonyStore.withdraw(home, `siege:${room}:probe`);
      ColonyStore.withdraw(home, `siege:${room}:bounce`);
      if (bouncers.length > 0 && op.state !== "leave") this.goHome(room, op, bouncers);
    }

    if (op.state === "wait") {
      this.wishes(room, op, false);
      ColonyStore.withdraw(home, `siege:${room}:raid`);
      const idle = all.filter((c) => /:raid$/.test(c.memory.req ?? ""));
      if (idle.length > 0) this.goHome(room, op, idle);
      if (Game.time >= (op.retry ?? 0)) this.set(room, op, "scout", "looking again");
      if (fighters.length > 0) this.goHome(room, op, fighters);
      return;
    }

    if (op.state === "scout") {
      if (!seen) {
        ColonyStore.request(home, { key: `siege:${room}:scout`, role: "siege", kind: "scout", want: 1, priority: Tuning.SIEGE_SPAWN_PRIORITY, memory: { siege: room }, by: this.label, reason: `a look at ${room} before a siege` });
        for (const c of all) if (!bouncers.includes(c)) this.send(c, room, `scouting ${room} for a siege`);
        return;
      }
      // The scout walked straight here: its age is the length of the way.
      const scout = all.find((c) => c.body.length === 1 && c.pos.roomName === room);
      const age = scout ? CREEP_LIFE_TIME - (scout.ticksToLive ?? CREEP_LIFE_TIME) : 0;
      if (op.walk === undefined && age > 0 && age < 600) op.walk = age;
      let facts = SiegeScan.scan(seen);
      // Planned for the room as our nuke will leave it.
      if (nuke) facts = { ...facts, map: NukeChoice.hit(facts.map, nuke).after };
      return this.choose(room, op, home, facts);
    }

    if (op.state === "gather") {
      const no = this.spare(home);
      const want = (op.squad?.w ?? 0) + (op.squad?.h ?? 0) + (op.squad?.r ?? 0);
      this.wishes(room, op, !no && op.spent < (op.budget ?? Infinity));
      const wait = SiegeProcess.waitingSpot(home);
      for (const c of fighters) {
        if (c.pos.roomName !== home) this.send(c, home, "gathering for a siege");
        else if (wait && !c.memory.task && Math.max(Math.abs(c.pos.x - wait.x), Math.abs(c.pos.y - wait.y)) > Tuning.PARKING_RANGE) c.memory.task = { t: "park", id: "", x: wait.x, y: wait.y, by: this.label, why: "gathering for a siege, clear of the spawns and storage" };
      }
      const need = this.travelTicks(home, room) + Tuning.SIEGE_MIN_LIFE;
      const failed = this.labsSet(op, home) ? this.boostAll(op, home, fighters) : undefined;
      if (failed) {
        this.set(room, op, "leave", failed);
        this.tell(room, op, `given up for now. ${failed}.`);
      } else if (fighters.length >= want && fighters.every((c) => (c.ticksToLive ?? 0) >= need && this.fit(op, c))) {
        delete op.grew;
        op.stage = this.stagingRoom(home, room);
        this.set(room, op, "march", `the squad of ${fighters.length} is complete`);
      } else {
        // A squad that stops growing is not waited for until its first
        // creeps are old. Seen in self-play: ten of eleven creeps stood
        // at home for 500 ticks, the squad was given up, and the same
        // happened again 3,000 ticks later: 130,000 energy for nothing.
        if (!op.grew || op.grew.n !== fighters.length || op.grew.at < op.since) op.grew = { n: fighters.length, at: Game.time };
        const stalled = !no && fighters.length > 0 && Game.time - op.grew.at > Tuning.SIEGE_GATHER_STALL;
        // The oldest creep sets the clock: once it has less life to
        // spare than one more creep takes to make, waiting cannot help,
        // and once it has none the squad as it stands cannot go at all.
        const slack = fighters.length > 0 ? Math.min(...fighters.map((c) => c.ticksToLive ?? CREEP_LIFE_TIME)) - need : Infinity;
        const lastCall = slack < Tuning.SIEGE_GATHER_LAST_CALL;
        const late = Game.time - op.since > Tuning.SIEGE_GATHER_TICKS || slack < 0;
        const role = (c: Creep): "w" | "h" | "r" => (c.body.some((p) => p.type === WORK) ? "w" : c.body.some((p) => p.type === RANGED_ATTACK) ? "r" : "h");
        const have = { w: 0, h: 0, r: 0 };
        for (const c of fighters) have[role(c)]++;
        const sq = op.squad ?? { w: 0, h: 0, r: 0 };
        // Short of wreckers only, and by no more than a third of them:
        // the wall takes longer, the healing is what it was sized to be.
        const goShort = have.h >= sq.h && have.r >= sq.r && have.w < sq.w && have.w >= Math.max(1, Math.ceil((sq.w * 2) / 3)) && fighters.every((c) => (c.ticksToLive ?? 0) >= need && this.fit(op, c));
        if ((stalled || late || lastCall) && goShort) {
          op.stage = this.stagingRoom(home, room);
          this.tell(room, op, `${stalled ? `no further creep could be made for ${Game.time - op.grew.at} ticks` : "its first creeps cannot wait for another to be made"}. The squad goes ${sq.w - have.w} wrecker(s) short, with ${have.w} of ${sq.w}: the wall takes longer, the healing is as planned.`);
          this.set(room, op, "march", `the squad of ${fighters.length} goes ${sq.w - have.w} wrecker(s) short`);
          delete op.grew;
        } else if (stalled || late) {
          const made = fighters.length > 0;
          const why = no ?? (made ? `only ${fighters.length} of ${want} creeps could be made from spare spawn time in ${Game.time - op.since} ticks` : "the squad could not be gathered in time from spare spawn time");
          // Energy went into creeps that never left: not tried again
          // until the owner calls it.
          if (made && !no) op.rest = why;
          delete op.grew;
          this.set(room, op, "leave", why);
          this.tell(room, op, `given up for now. ${op.why}.`);
        } else if (no) op.why = `waiting: ${no}`;
      }
      return;
    }

    if (op.state === "march") {
      const stage = op.stage ?? home;
      // A squad pulling back walks out as it fights: together, healing.
      for (const c of op.regroup ? this.cover(room, op, fighters) : fighters) this.send(c, stage, `meeting in ${stage} before ${room}`);
      SiegeProcess.clearDoor(fighters, stage);
      this.guard(room, fighters);
      if (op.regroup) this.wishes(room, op, !this.spare(home));
      const met = fighters.length > 0 && fighters.every((c) => c.pos.roomName === stage && !c.memory.task);
      if (op.regroup && !met) this.block(room, op, home, all);
      // The walk to the meeting room has a time limit: several times the
      // walk itself. A squad that does not meet by then is on a way that
      // cannot be walked; it comes home to be taken apart, and the
      // failure is counted (see the wait after "leave").
      const limit = this.travelTicks(home, stage) * Tuning.SIEGE_MARCH_FACTOR + Tuning.SIEGE_REGROUP_WAIT;
      if (fighters.length === 0) {
        if (!op.regroup) op.unmet = (op.unmet ?? 0) + 1;
        this.set(room, op, "leave", "no creep of the squad is left");
      } else if (!met && Game.time - op.since > limit) {
        op.unmet = (op.unmet ?? 0) + 1;
        this.tell(room, op, `the squad did not meet in ${stage} within ${limit} ticks: the way there cannot be walked, it seems. It comes home.`);
        this.set(room, op, "leave", `the squad did not meet in ${stage} within ${limit} ticks`);
      } else if (fighters.every((c) => c.pos.roomName === stage && !c.memory.task)) {
        delete op.unmet;
        if (op.regroup) {
          const want = (op.squad?.w ?? 0) + (op.squad?.h ?? 0) + (op.squad?.r ?? 0);
          const healed = fighters.every((c) => c.hits === c.hitsMax);
          if (!healed || (fighters.length < want && Game.time - op.since < Tuning.SIEGE_REGROUP_WAIT)) {
            op.why = healed ? `healed; waiting next door for ${want - fighters.length} more creep(s)` : "healing next door before going in again";
            return;
          }
          delete op.regroup;
          delete op.plan;
          delete op.brain;
          delete op.entry;
        }
        // The creep that blocks the safe mode is made now, the squad being
        // complete, and the squad gives it a little time to catch up.
        const blocker = this.block(room, op, home, all);
        if (!blocker || Game.time - op.since > Tuning.SIEGE_BLOCK_WAIT_TICKS) this.set(room, op, "fight", `the squad met in ${stage} and goes in together`);
        else op.why = `the squad met in ${stage} and waits for the creep that will block the safe mode`;
      }
      return;
    }

    if (op.state === "fight") {
      this.block(room, op, home, all);
      this.fight(room, op, home, fighters);
      return;
    }

    // leave
    this.wishes(room, op, false);
    ColonyStore.withdraw(home, `siege:${room}:block`);
    ColonyStore.withdraw(home, `siege:${room}:raid`);
    ColonyStore.withdraw(home, `siege:${room}:scout`);
    this.goHome(room, op, this.cover(room, op, all));
    if (all.length === 0 && SiegeTargets.has(room) && !SiegeTargets.refusal(room)) {
      delete op.plan;
      delete op.brain;
      delete op.entry;
      // A squad that never reached its meeting room is not simply made
      // again: each such failure makes the wait four times as long, and
      // after SIEGE_UNMET_LIMIT of them the siege rests for good, until
      // it is called again by hand.
      const unmet = op.unmet ?? 0;
      if (op.rest) {
        op.retry = Game.time + Tuning.SIEGE_MET_TICKS * 50;
        this.tell(room, op, `${op.rest}. Their energy is spent, so no more are made; call besiege("${room}") again when the spawns have time to spare.`);
        this.set(room, op, "wait", `${op.rest}; resting until called again`);
        delete op.rest;
      } else if (unmet >= Tuning.SIEGE_UNMET_LIMIT) {
        op.retry = Game.time + Tuning.SIEGE_MET_TICKS * 50;
        this.tell(room, op, `${unmet} squads in a row never reached the room where they meet. No more are made; call besiege("${room}") again once the way is open.`);
        this.set(room, op, "wait", `${unmet} squads in a row never reached their meeting room; resting until called again`);
      } else {
        op.retry = Game.time + Tuning.SIEGE_RETRY_TICKS * 4 ** unmet;
        this.set(room, op, "wait", `${op.why}; looking again later`);
      }
    }
  }

  // A joint siege: what the ally's creeps there lack comes on top of
  // the squad just decided. Returns the words for the reason.
  private forAlly(room: string, op: Op, facts: SiegeFacts, energy: number, tier: Tier): string {
    const seen = Game.rooms[room];
    if (!seen || SiegeTargets.all()[room]?.goal !== "ally" || !op.squad || op.squad.w === 0) return "";
    const count = (c: Creep, type: BodyPartConstant): number => c.body.filter((p) => p.type === type && p.hits > 0).length;
    const guests = seen.find(FIND_HOSTILE_CREEPS).filter((c) => SiegeTargets.friend(c.owner.username));
    const arsenal = Arsenal.of(energy, tier);
    const add = SiegeProcess.lacks(guests.map((c) => ({ x: c.pos.x, y: c.pos.y, heal: count(c, HEAL), ranged: count(c, RANGED_ATTACK) })), facts.map, Arsenal.healing(arsenal.healer, tier));
    const r = Math.min(add.r, Math.max(0, Tuning.SIEGE_MAX_RANGED - op.squad.r));
    if (add.h + r === 0) return "";
    op.squad = { w: op.squad.w, h: op.squad.h + add.h, r: op.squad.r + r };
    op.cost = (op.cost ?? 0) + add.h * Arsenal.cost(arsenal.healer) + r * Arsenal.cost(arsenal.ranged);
    op.brought = `the ally ${add.why}, so the squad brings ${add.h} more healer(s) and ${r} more ranged fighter(s)`;
    this.tell(room, op, `${op.brought}.`);
    return `; ${op.brought}`;
  }

  // From what is seen of the room: go straight in, with or without
  // boosts; else drain the towers standing; else wear them down from
  // the border; else wait.
  // While the gap is being widened nobody goes through it. Every order
  // to move further than two tiles from the places at the wall is
  // dropped: the brain sends a ranged fighter after a creep in the open
  // near the wall, an unbroken wall stops that walk, and a gap one tile
  // wide does not. In a practice match the fighter went through alone,
  // was shot down by the towers and died on the gap tile with every
  // healer two tiles away.
  static holdAtWall(orders: { units: { [id: string]: { move?: { x: number; y: number } } } }, plan: SquadPlan): void {
    const posts = plan.ways.slice(0, 1).flatMap((w) => [...w.stand, ...w.support]);
    if (posts.length === 0) return;
    for (const order of Object.values(orders.units)) {
      const to = order.move;
      if (to && !posts.some((t) => Math.max(Math.abs(t.x - to.x), Math.abs(t.y - to.y)) <= 2)) delete order.move;
    }
  }

  // Whether the gap this fight has broken is wide enough to pass side
  // by side ("open"), or which wall to break to make it so: the
  // cheapest of the gap's own tiles the defender has built back and the
  // walls right beside it. Undefined when there is nothing to break
  // there, or the fight has broken as many walls as it may.
  static widen(op: { gaps?: { tiles: Array<{ x: number; y: number }> }; fallen?: number }, entries: Entry[], map: SiegeMap): Entry | "open" | undefined {
    const gaps = op.gaps?.tiles ?? [];
    const walled = (t: { x: number; y: number }): boolean => map.barriers.some((b) => b.x === t.x && b.y === t.y);
    if (gaps.filter((t) => !walled(t)).length >= Tuning.SIEGE_GAP_WIDTH) return "open";
    if ((op.fallen ?? 0) >= Tuning.SIEGE_WIDEN_BREAKS) return undefined;
    const beside = entries.filter((e) => walled(e) && gaps.some((g) => Math.abs(g.x - e.x) + Math.abs(g.y - e.y) <= 1));
    return beside.sort((a, b) => a.hits - b.hits)[0];
  }

  // One tick of gathering inside the gap a fallen wall left. Every creep
  // gets a tile of its own on the far side of the gap, toward the next
  // wall, off the gap and not beside a wall (FormUp.ts, as at the
  // border). Healers heal; a wrecker beside the gap takes down a rampart
  // the defender builds back into it. Returns "go" when all stand on
  // their tiles, "wait" while they do not, "file" where there is no room
  // inside or the wait grows too long (the walk is then judged as a
  // file), or the reason to go home: a creep below half its hits.
  private muster(room: string, op: Op, active: Creep[], map: SiegeMap, next: Entry, target: Room, healEach: number): string {
    const gap = op.gap!;
    const far = (t: { x: number; y: number }): number => Math.max(Math.abs(t.x - next.front.x), Math.abs(t.y - next.front.y));
    if (op.muster?.fallen !== op.fallen) {
      const inside = FormUp.tiles(map, gap, active.length * 6).filter((t) => far(t) < far(gap));
      op.muster = { fallen: op.fallen ?? 0, at: Game.time, form: { since: op.since, tiles: inside.slice(0, active.length), who: {} } };
    }
    const m = op.muster!;
    if (m.form.tiles.length < active.length) return "file";
    // Creeps come through the gap one a tick, so the first ones inside
    // are healed from outside, at range, for as long as that takes.
    // Where the towers do more than that on the gathering ground, nobody
    // goes in to gather (seen in a practice match: 750 to 990 a tick
    // against 500, and the first wrecker through died).
    if (m.safe === undefined) {
      const healers = active.filter((c) => c.body.some((p) => p.type === HEAL)).length;
      const worst = Math.max(...m.form.tiles.map((t) => EntryScore.damageAt(map, t)));
      // And only a tile within two of the gap is in reach of healers
      // still outside; further in, fire above what the one healer that
      // follows next can mend is too much. With five healers the sum above covered the
      // towers, the gathering tiles lay four past the gap, and the
      // first wrecker stood there with nobody in reach (four practice
      // runs: 870 to 990 a tick against 0 to 200, one wrecker dead).
      const reach = Tuning.SIEGE_MUSTER_REACH;
      const bare = m.form.tiles.some((t) => Math.max(Math.abs(t.x - gap.x), Math.abs(t.y - gap.y)) > reach && EntryScore.damageAt(map, t) > healEach);
      m.safe = worst <= (healers * healEach) / 3 && !bare;
      if (!m.safe) this.decide(`${room}: no gathering inside the gap at ${gap.x},${gap.y}: the towers do ${Math.round(worst)} a tick there and the ${healers} healers mend ${Math.round((healers * healEach) / 3)} from outside`);
    }
    if (!m.safe) return "file";
    if (m.at === Game.time) this.decide(`${room}: a wall is down; the squad gathers inside the gap at ${gap.x},${gap.y} before it walks on to ${next.x},${next.y}`);
    const rebuilt = target.find(FIND_STRUCTURES).find((b) => b.structureType === STRUCTURE_RAMPART && b.pos.x === gap.x && b.pos.y === gap.y && !(b as OwnedStructure).my);
    if (rebuilt) for (const c of active) if (c.body.some((p) => p.type === WORK && p.hits > 0) && c.pos.getRangeTo(rebuilt) <= 1) c.dismantle(rebuilt);
    const placed = FormUp.step(m.form, active, gap, room, map);
    for (const c of active) {
      if (!c.body.some((p) => p.type === HEAL)) continue;
      const hurt = active.filter((o) => o.hits < o.hitsMax && c.pos.getRangeTo(o) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
      if (hurt) c.pos.getRangeTo(hurt) <= 1 ? c.heal(hurt) : c.rangedHeal(hurt);
    }
    const low = active.find((c) => c.hits < c.hitsMax * Tuning.SIEGE_MUSTER_ABORT);
    if (low) return `while it gathered inside the gap a creep fell to ${low.hits} of ${low.hitsMax} hits`;
    if (placed) return "go";
    if (Game.time - m.at >= Tuning.SIEGE_FORM_UP_TICKS) return "file";
    return "wait";
  }

  // Looked at before a squad is made: with the first wall gone, can the
  // squad walk from it to the next thing to break? The same judgement
  // the squad makes on the spot after the wall has fallen (walkOn, in
  // single file), with the bodies and boosts it would be made of.
  // Whether breaking `first` is followed by a walk to the next thing to
  // break, further than a squad covers without leaving its places.
  static walksOn(map: SiegeMap, arsenal: Arsenal, first: Entry): boolean {
    if (first.open) return false;
    const after: SiegeMap = { ...map, barriers: map.barriers.filter((b) => b.x !== first.x || b.y !== first.y) };
    const entries = EntryScore.entries(after, arsenal);
    const vital = entries.filter((e) => after.vital.some((v) => (v.type === STRUCTURE_TOWER || v.type === STRUCTURE_SPAWN) && v.x === e.x && v.y === e.y));
    const next = EntryScore.choose(vital.length > 0 ? vital : entries).best;
    return next !== undefined && Math.max(Math.abs(next.front.x - first.front.x), Math.abs(next.front.y - first.front.y)) > Tuning.SIEGE_WALK_ON_FREE;
  }

  // Why the squad should not walk from a border to the wall `entry`,
  // for each border with a way there; undefined where it can. Judged
  // like the walk on from a fallen wall: in file, two healers beside
  // the creep that is hit, the rest at range, and what that creep loses
  // summed over the tiles of the shortest walk. (Twelve practice
  // sieges chose a wall behind the base because the gate was thick,
  // walked thirty tiles past two towers and never reached it.)
  static approach(map: SiegeMap, arsenal: Arsenal, healers: number, entry: Entry): { [side: number]: string | undefined } {
    const out: { [side: number]: string | undefined } = {};
    const each = Arsenal.healing(arsenal.healer, arsenal.tier);
    const inFile = Math.min(2, healers) * each + (Math.max(0, healers - 2) * each) / 3;
    const soak = (raw: number): number => Math.max(Arsenal.taken(raw, arsenal.wrecker, arsenal.tier), Arsenal.taken(raw, arsenal.healer, arsenal.tier));
    const hits = Math.min(Arsenal.parts_(arsenal.wrecker).length, Arsenal.parts_(arsenal.healer).length) * 100;
    for (const [side, door] of Object.entries(EntryScore.doors(map, entry.stand))) {
      const fire = EntryScore.walkIn(map, entry.stand, door);
      if (fire.length <= Tuning.SIEGE_WALK_ON_FREE) {
        out[Number(side)] = undefined;
        continue;
      }
      // A long walk under heavy fire has not been held together yet: in
      // eighteen practice sieges of thirty tiles past two towers the
      // file broke somewhere on the way every time, and whoever fell
      // behind died with a third of the healing or none. The measure is
      // the tower fire summed over the tiles of the walk; the limit lies
      // above every walk the test worlds' sieges make and below that one.
      const summed = fire.reduce((sum, f) => sum + f, 0);
      if (summed > Tuning.SIEGE_APPROACH_FIRE) {
        out[Number(side)] = `the walk to the wall at ${entry.x},${entry.y} is ${fire.length} tiles under tower fire of up to ${Math.round(Math.max(...fire))} a tick, ${Math.round(summed)} summed over the way; a squad has not yet held together through more than ${Tuning.SIEGE_APPROACH_FIRE}`;
        continue;
      }
      const lost = fire.reduce((sum, f) => sum + Math.max(0, soak(f + (map.shots ?? 0)) - inFile), 0);
      out[Number(side)] = lost <= hits * Tuning.SIEGE_WALK_ON_HITS ? undefined : `the walk to the wall at ${entry.x},${entry.y} is ${fire.length} tiles under up to ${Math.round(Math.max(...fire))} damage a tick; in file the ${healers} healers mend ${Math.round(inFile)}, so one creep would lose about ${Math.round(lost)} hits on the way`;
    }
    return out;
  }

  static wayOn(map: SiegeMap, arsenal: Arsenal, squad: { w: number; h: number; r: number }, first: Entry): string | undefined {
    if (first.open) return undefined;
    const after: SiegeMap = { ...map, barriers: map.barriers.filter((b) => b.x !== first.x || b.y !== first.y) };
    const entries = EntryScore.entries(after, arsenal);
    const vital = entries.filter((e) => after.vital.some((v) => (v.type === STRUCTURE_TOWER || v.type === STRUCTURE_SPAWN) && v.x === e.x && v.y === e.y));
    const next = EntryScore.choose(vital.length > 0 ? vital : entries).best;
    if (!next) return undefined;
    const body = (b: SiegeBody): Array<{ type: string }> => Arsenal.parts_(b).map((type) => ({ type }));
    const at = (i: number): { x: number; y: number } => first.stand[i % Math.max(1, first.stand.length)] ?? first.front;
    const ours = [
      ...Array.from({ length: squad.w }, (_, i) => ({ pos: at(i), body: body(arsenal.wrecker) })),
      ...Array.from({ length: squad.h }, (_, i) => ({ pos: at(i), body: body(arsenal.healer) })),
    ];
    const soak = (raw: number): number => Math.max(Arsenal.taken(raw, arsenal.wrecker, arsenal.tier), Arsenal.taken(raw, arsenal.healer, arsenal.tier));
    return SiegeProcess.walkOn(after, ours, next, Arsenal.healing(arsenal.healer, arsenal.tier), Tuning.SIEGE_WIDEN_GAPS, soak);
  }

  // Why the squad should not walk on to `next` after a wall has fallen,
  // or undefined if it can. The fire along the way is taken at its
  // worst tile on the straight line there; in file the squad heals with
  // two healers beside the struck creep and the others at range.
  // (A short walk under a little more fire than that is made: squads
  // in the test worlds cross seven tiles to a tower without loss.)
  static walkOn(map: SiegeMap, squad: Array<{ pos: { x: number; y: number }; body: Array<{ type: string }> }>, next: Entry, healEach: number, gathered = false, soak: (raw: number) => number = (raw) => raw): string | undefined {
    if (squad.length === 0) return undefined;
    const from = squad.reduce((best, c) => (Math.max(Math.abs(c.pos.x - next.front.x), Math.abs(c.pos.y - next.front.y)) < Math.max(Math.abs(best.pos.x - next.front.x), Math.abs(best.pos.y - next.front.y)) ? c : best)).pos;
    const steps = Math.max(Math.abs(from.x - next.front.x), Math.abs(from.y - next.front.y));
    if (steps <= Tuning.SIEGE_WALK_ON_FREE) return undefined;
    let worst = 0;
    for (let i = 0; i <= steps; i++) worst = Math.max(worst, EntryScore.damageAt(map, { x: Math.round(from.x + ((next.front.x - from.x) * i) / steps), y: Math.round(from.y + ((next.front.y - from.y) * i) / steps) }));
    const healers = squad.filter((c) => c.body.some((p) => p.type === "heal") && !c.body.some((p) => p.type === "work" || p.type === "ranged_attack")).length;
    // Gathered inside the gap and walking as a block, three healers
    // stand beside the creep that is hit.
    const beside = gathered ? 3 : 2;
    const inFile = Math.min(beside, healers) * healEach + (Math.max(0, healers - beside) * healEach) / 3;
    // What the creep the towers pick loses on the way, at the worst
    // rate all the way: more than half of the squad's weakest body, and
    // the walk is not made.
    // Defenders seen shooting reach the walk as well; boosted TOUGH
    // parts cut what is taken (`soak`).
    worst += map.shots ?? 0;
    const lost = Math.max(0, soak(worst) - inFile) * steps;
    const hits = Math.min(...squad.map((c) => c.body.length * 100));
    if (lost <= hits * Tuning.SIEGE_WALK_ON_HITS) return undefined;
    return `the next wall at ${next.x},${next.y} is ${steps} tiles further in, ${gathered ? "even gathered inside the gap and walking as a block," : "through the gap in single file"} under up to ${Math.round(worst)} damage a tick; ${gathered ? "as a block" : "in file"} the ${healers} healers mend ${Math.round(inFile)}, so one creep would lose about ${Math.round(lost)} of its ${hits} hits on the way`;
  }

  private choose(room: string, op: Op, home: string, seen: SiegeFacts): void {
    // Defenders met in an earlier fight there count for a while, though
    // none may be in sight now.
    let facts = this.measured(op, seen);
    const met = op.met && Game.time - op.met.at < Tuning.SIEGE_MET_TICKS ? op.met : undefined;
    const hidden = met !== undefined && (seen.map.melee ?? 0) + (seen.map.shots ?? 0) < met.force;
    if (met && hidden) facts = { ...facts, defenders: met.units.map((u) => ({ ...u })), map: { ...facts.map, armed: met.armed, melee: met.melee, shots: met.shots, sortie: met.sortie } };
    if (SiegeTargets.all()[room]?.goal === "claim" && facts.safeMode === 0 && !facts.map.vital.some((v) => v.type === STRUCTURE_TOWER || v.type === STRUCTURE_SPAWN)) return this.watch(room, op, home);
    const energy = Game.rooms[home]?.energyCapacityAvailable ?? 0;
    delete op.block;
    this.planBlock(room, op, home);
    const spawns = SiegeProcess.freeSpawns(home);
    const working = Math.min(Tuning.SIEGE_WORKING_TICKS, Math.max(0, 1500 - this.travelTicks(home, room) - 50));
    // Without boosts if that works; else the lowest tier that does and
    // that the room holds the compounds for, twice over: the squad and
    // one relief.
    // The border the squad would come over: walls are judged from there.
    const stageSide = Object.entries(Game.map.describeExits(room) ?? {}).find(([, name]) => name === this.stagingRoom(home, room))?.[0];
    if (stageSide) facts = { ...facts, from: Number(stageSide) };
    let d = SiegeProcess.decide(facts, energy, working, spawns);
    let tier: Tier = 0;
    // Not again where the squad broke a wall and could not walk on.
    if (op.noWalk && Game.time < op.noWalk.until) d = { ...d, go: false, why: `a squad broke a wall there at tick ${op.noWalk.at} and came home: ${op.noWalk.why}` };
    // Where to cross each border, and for which wall. Of the walls that
    // cost about the same to break, each border gets the one nearest on
    // foot to it: in self-play the squad came from the north, and the
    // wall that scored a little better lay behind the whole base.
    const ways = EntryScore.entries(facts.map, Arsenal.of(energy, 0));
    delete op.doors;
    delete op.aims;
    delete op.aim;
    if (ways[0]) {
      const steps: { [side: string]: number } = {};
      op.doors = {};
      op.aims = {};
      for (const e of ways.filter((w) => w.sizing.ok === ways[0].sizing.ok && w.cost <= ways[0].cost * Tuning.SIEGE_DOOR_COST_SLACK).slice(0, Tuning.SIEGE_DOOR_CHOICES)) {
        for (const [side, t] of Object.entries(EntryScore.doors(facts.map, e.stand))) {
          // The cheapest wall stays unless another saves a real walk.
          if (steps[side] !== undefined && steps[side] <= t.steps + Tuning.SIEGE_DOOR_STEPS_SAVED) continue;
          steps[side] = t.steps;
          op.doors[Number(side)] = { x: t.x, y: t.y };
          op.aims[Number(side)] = { x: e.x, y: e.y };
        }
      }
    }
    if (met && hidden) d.why = `${d.why} (counting the defenders met there at tick ${met.at}: ${met.melee} a tick from the wall, ${met.shots} at range; none of that in sight now)`;
    const homeRoom = Game.rooms[home];
    if (!d.go && facts.safeMode === 0 && homeRoom && SiegeBoosts.service.ready(home)) {
      const have = SiegeBoosts.stock(homeRoom);
      for (const t of [1, 2, 3] as Tier[]) {
        const boosted = SiegeProcess.decide(facts, energy, working, spawns, t);
        if (!boosted.go) continue;
        const short = SiegeBoosts.missing(have, SiegeBoosts.forSquad(Arsenal.of(energy, t), boosted.squad!).compounds, Tuning.SIEGE_BOOST_WAVES);
        if (short.length > 0) {
          d.why = `${d.why}. With tier ${t} boosts it would work, but ${home} is short of ${short.join(", ")}`;
          continue;
        }
        d = boosted;
        tier = t;
        break;
      }
    }
    // The wall a border was given is one the planner did not judge: it
    // looked at the cheapest. A border's wall with no way on behind it
    // is dropped, and the squad comes in for the wall that was judged.
    if (d.go && d.squad && d.best && op.aims && op.doors) {
      const arsenal = Arsenal.of(energy, tier);
      for (const side of Object.keys(op.aims)) {
        const aim = op.aims[Number(side)];
        if (aim.x === d.best.x && aim.y === d.best.y) continue;
        const entry = ways.find((w) => w.x === aim.x && w.y === aim.y);
        if (entry && !SiegeProcess.wayOn(facts.map, arsenal, d.squad, entry) && !SiegeProcess.approach(facts.map, arsenal, d.squad.h, entry)[Number(side)]) continue;
        const judged = EntryScore.doors(facts.map, d.best.stand)[Number(side)];
        if (judged && !SiegeProcess.approach(facts.map, arsenal, d.squad.h, d.best)[Number(side)]) {
          op.doors[Number(side)] = { x: judged.x, y: judged.y };
          op.aims[Number(side)] = { x: d.best.x, y: d.best.y };
        } else {
          delete op.doors[Number(side)];
          delete op.aims[Number(side)];
        }
      }
    }
    // The judged wall itself may have no walk from this border that
    // the squad can heal through: then its door here goes as well.
    if (d.go && d.squad && d.best && op.aims && op.doors) {
      const arsenal = Arsenal.of(energy, tier);
      const walks = SiegeProcess.approach(facts.map, arsenal, d.squad.h, d.best);
      for (const side of Object.keys(op.aims)) {
        const aim = op.aims[Number(side)];
        if (aim.x !== d.best.x || aim.y !== d.best.y || !walks[Number(side)]) continue;
        delete op.doors[Number(side)];
        delete op.aims[Number(side)];
      }
      // The border the squad comes over keeps the wall nearest on foot
      // that it was given above (in a practice room that wall was taken
      // with a spawn and two towers, where the cheapest one beside it
      // was stood at for 850 ticks). Left without one, it gets the door
      // and the wall that were judged from there.
      if (stageSide && !op.doors[Number(stageSide)]) {
        const door = EntryScore.doors(facts.map, d.best.stand)[Number(stageSide)];
        if (door && !walks[Number(stageSide)]) {
          op.doors[Number(stageSide)] = { x: door.x, y: door.y };
          op.aims[Number(stageSide)] = { x: d.best.x, y: d.best.y };
        } else d = { ...d, go: false, why: `from ${this.stagingRoom(home, room)}, where the squad would come over, ${walks[Number(stageSide)] ?? `the wall at ${d.best.x},${d.best.y} cannot be walked to`}` };
      }
    }
    if (tier > 0) op.tier = tier;
    else delete op.tier;
    delete op.mode;
    delete op.quiet;
    // Straight in is not possible: can the towers be emptied first?
    // (Not again for a long while where it was tried and did nothing.)
    const tried = op.noDrain && Game.time < op.noDrain.until ? op.noDrain : undefined;
    const drain = !d.go && !tried && facts.safeMode === 0 && facts.map.towers.length > 0 ? Drain.plan(facts, Arsenal.of(energy, 0), working) : undefined;
    if (!d.go && tried) d.why = `${d.why}. Draining was tried and given up at tick ${tried.at}: ${tried.why}`;
    if (drain?.ok) {
      op.mode = "drain";
      op.squad = { w: 0, h: drain.healers!, r: 0 };
      op.cost = drain.healers! * Arsenal.cost(Arsenal.of(energy, 0).healer);
      op.budget = Math.ceil(drain.energy! * Tuning.SIEGE_HEAL_MARGIN);
      this.set(room, op, "gather", `${drain.why}. Straight in: ${d.why}`);
      return;
    }
    if (!d.go && drain) d.why = `${d.why}. Draining: ${drain.why}`;
    // Neither works: can the towers be worn down from the border? A
    // creep on an exit tile is under fire only every other tick.
    const next = this.stagingRoom(home, room);
    const side = Attrition.side(room, next);
    const worse = op.noAttrit && Game.time < op.noAttrit.until ? op.noAttrit : undefined;
    if (!d.go && worse) d.why = `${d.why}. Wearing down was tried and given up at tick ${worse.at}: ${worse.why}`;
    const worn = !d.go && !worse && facts.safeMode === 0 && side ? Attrition.plan(facts, energy, this.travelTicks(home, room), side) : undefined;
    if (worn?.ok) {
      op.mode = "attrition";
      op.stage = next;
      op.squad = { w: 0, h: 0, r: 0 };
      const tile = worn.tile!;
      if (op.attr?.phase === "run" && op.attr.x === tile.x && op.attr.y === tile.y && op.attr.next === next) {
        // Already bouncing there: carry on.
        this.set(room, op, "attrit", `bouncing at ${tile.x},${tile.y}: the towers have spent about ${op.attr.theirs} energy on it, we ${op.spent}. Straight in: ${d.why}`);
        return;
      }
      op.attr = { phase: "probe", x: tile.x, y: tile.y, next, damage: worn.damage!, towers: worn.towers!, body: [worn.body!.tough, worn.body!.heal, worn.body!.move], probe: worn.probe!.tough, passes: 0, theirs: op.attr?.theirs ?? 0, mark: Game.time, markTheirs: op.attr?.theirs ?? 0, onStation: 0, last: {} };
      this.set(room, op, "attrit", `probing the border at ${tile.x},${tile.y}. If the towers fire: ${worn.why}. Straight in: ${d.why}`);
      return;
    }
    if (!d.go && worn) d.why = `${d.why}. Wearing down: ${worn.why}`;
    // Nothing works at the room itself: meanwhile, cut off what feeds
    // it. Outposts have no towers, so this needs no more than a pair.
    if (!d.go && Tuning.SIEGE_RAID_FALLBACK && facts.safeMode === 0 && energy >= 500 && (op.raid?.until ?? 0) <= Game.time) {
      op.mode = "raid";
      op.note = d.why;
      this.set(room, op, "raid", `raiding its outposts meanwhile. At the room itself: ${d.why}`);
      this.tell(room, op, `not started at the room itself. ${d.why}. A pair of raiders goes for its outposts meanwhile.`);
      return;
    }
    if (!d.go) {
      this.set(room, op, "wait", d.why);
      op.retry = Game.time + (facts.safeMode > 0 ? facts.safeMode : Tuning.SIEGE_RETRY_TICKS);
      this.tell(room, op, `not started. ${d.why}. Looking again in ${op.retry - Game.time} ticks.`);
      return;
    }
    op.squad = d.squad;
    if (d.shoot) op.shoot = true;
    else delete op.shoot;
    // The budget is for the siege, not for each try: what earlier
    // squads cost stays counted, and a try that would go past it is not
    // begun. Naming the room again grants a new one.
    const budget = Math.max(op.budget ?? 0, (d.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS);
    if (op.spent > 0 && op.spent + (d.cost ?? 0) > budget) {
      op.retry = Game.time + Tuning.SIEGE_MET_TICKS * 50;
      this.set(room, op, "wait", `the budget is spent: ${op.spent} energy of at most ${budget}, and another squad costs ${d.cost}; resting until called again`);
      this.tell(room, op, `${op.spent} energy of its budget of ${budget} is spent and another squad would cost ${d.cost}. No more are made; call besiege("${room}") again to grant a new budget.`);
      return;
    }
    op.cost = d.cost;
    d.why += this.forAlly(room, op, facts, energy, tier);
    op.budget = budget;
    this.set(room, op, "gather", tier > 0 ? `${d.why}; boosted, tier ${tier}` : d.why);
    return;
  }

  // The goal "outposts": a pair of raiders goes from one of the named
  // player's outposts to the next and hits that player's creeps there,
  // nobody else's. They leave a room whose guards are too strong, and a
  // room where another player's creep hits them.
  private raid(room: string, op: Op, home: string, raiders: Creep[], all: Creep[]): void {
    const key = `siege:${room}:raid`;
    const owner = Game.rooms[room]?.controller?.owner?.username ?? op.raid?.owner ?? Intel.of(room)?.owner;
    if (!owner) {
      // Who owns it is not known yet: one look first.
      if (op.state !== "scout") this.set(room, op, "scout", "finding out who owns the room");
      ColonyStore.request(home, { key: `siege:${room}:scout`, role: "siege", kind: "scout", want: 1, priority: Tuning.SIEGE_SPAWN_PRIORITY, memory: { siege: room }, by: this.label, reason: `a look at ${room} before a raid on its outposts` });
      for (const c of all) if (c.body.length === 1) this.send(c, room, `scouting ${room}`);
      return;
    }
    ColonyStore.withdraw(home, `siege:${room}:scout`);
    const r = (op.raid ??= { owner, rooms: [], quiet: {}, avoid: {}, theirs: 0, last: {}, hits: {}, counted: [], found: 0 });
    r.owner = owner;
    // Nothing was found last time: no new raiders until much later.
    if (r.until && Game.time < r.until) {
      ColonyStore.withdraw(home, key);
      op.retry = r.until;
      return this.set(room, op, "wait", `${op.why.replace(/; looking again.*$/, "")}; looking again at tick ${r.until}`);
    }
    const stop = (why: string): void => {
      ColonyStore.withdraw(home, key);
      delete r.at;
      r.until = Game.time + Tuning.SIEGE_RETRY_TICKS * (r.found > 0 ? 2 : 10);
      r.found = 0;
      this.set(room, op, "leave", op.mode === "raid" && op.note ? `${why}. At the room itself: ${op.note}` : why);
      this.tell(room, op, `raid on the outposts ended. ${why}. ${owner} lost about ${r.theirs} energy in creeps, we spent ${op.spent}.`);
    };
    if (ColonyStore.of(home).threat >= 2) return stop(`${home} is under attack and comes first`);

    // Rooms within reach that are nobody's home and not ours to work.
    if (op.state !== "raid" || r.rooms.length === 0) {
      r.rooms = Raid.candidates(
        room,
        (name) => Game.map.describeExits(name),
        (name) => {
          const seen = Game.rooms[name];
          const intel = Intel.of(name);
          return seen?.controller?.my === true || seen?.controller?.owner !== undefined || intel?.owner !== undefined || seen?.controller?.reservation?.username === this.spawnIn(home)?.owner.username;
        },
      );
      r.quiet = {};
      if (r.rooms.length === 0) return stop("no room near it could be an outpost");
      this.set(room, op, "raid", `looking at ${r.rooms.length} rooms near ${room} for outposts of ${owner}`);
    }

    const no = this.spare(home);
    if (no) ColonyStore.withdraw(home, key);
    else ColonyStore.request(home, { key, role: "siege", kind: "siegeRaid", want: Tuning.SIEGE_RAID_CREEPS, priority: Tuning.SIEGE_SPAWN_PRIORITY, fullOnly: true, memory: { siege: room }, by: this.label, reason: `raid on the outposts of ${room}, named by the owner` });
    if (raiders.length === 0) {
      if (Game.time - op.since > Tuning.SIEGE_GATHER_TICKS) stop(no ?? "no raider could be made from spare spawn time");
      return;
    }
    // They go as a pair and act only as a pair: the first waits at home
    // for the second, and one left alone walks home and waits there for
    // its replacement, for a limited time. Nobody goes in one at a time.
    if (raiders.length < Tuning.SIEGE_RAID_CREEPS) {
      r.short ??= Game.time;
      for (const c of raiders) {
        if (c.hits < c.hitsMax) c.heal(c);
        if (c.pos.roomName !== home) this.send(c, home, `waiting at home for the other raider before ${room}`);
      }
      if (Game.time - r.short > Tuning.SIEGE_STAGING_WAIT) stop(no ?? "the pair of raiders could not be completed in time");
      return;
    }
    delete r.short;
    // The trade, once it can be judged: after three raiders' worth.
    const each = raiders[0].body.reduce((sum, p) => sum + BODYPART_COST[p.type], 0);
    if (op.spent >= each * (Tuning.SIEGE_RAID_CREEPS + 1) && r.theirs < op.spent * Tuning.SIEGE_ATTRITION_RATIO) return stop("the raids cost more than they take");

    r.at ??= Raid.next(r.rooms, r.quiet, r.avoid, Game.time);
    if (!r.at) return stop(r.found > 0 ? `${owner}'s outposts are empty or guarded for now` : `no creep of ${owner} was found working near ${room}`);
    const at = r.at;
    const there = Game.rooms[at];
    const here = raiders.filter((c) => c.pos.roomName === at);
    for (const c of raiders) {
      if (c.hits < c.hitsMax) c.heal(c);
      if (c.pos.roomName !== at) this.send(c, at, `to ${at}, a room ${owner} may be working`);
    }
    if (!there || here.length === 0) return;

    const move = (to?: string): void => {
      for (const c of raiders) {
        delete r.last[c.name];
        delete c.memory.task;
      }
      r.at = to ?? Raid.next(r.rooms, r.quiet, r.avoid, Game.time, at);
    };
    // Somebody's home after all: not a place for two raiders.
    if (there.controller?.owner) {
      r.rooms = r.rooms.filter((name) => name !== at);
      return move();
    }
    const hostiles = there.find(FIND_HOSTILE_CREEPS);
    const foes = hostiles.filter((c) => c.owner.username === owner);
    const others = hostiles.filter((c) => c.owner.username !== owner);

    // Count what was killed: the creep a raider last shot is gone.
    for (const c of here) {
      const last = r.last[c.name];
      if (last && last.room === at && !foes.some((f) => f.id === last.id)) {
        if (!r.counted.includes(last.id)) {
          r.theirs += last.cost;
          r.counted.push(last.id);
          if (r.counted.length > 40) r.counted.shift();
        }
        delete r.last[c.name];
      }
    }
    // Another player's creep hit ours: leave, as the league rule says.
    const struck = here.some((c) => r.hits[c.name] !== undefined && c.hits < r.hits[c.name]);
    for (const c of raiders) r.hits[c.name] = c.hits;
    for (const name of Object.keys(r.hits)) if (!Game.creeps[name]) delete r.hits[name];
    const guards = foes.filter((c) => Raid.armed(c));
    if (struck && guards.length === 0 && others.some((c) => Raid.armed(c) && here.some((mine) => mine.pos.getRangeTo(c) <= 3))) {
      r.avoid[at] = Game.time + Tuning.SIEGE_RAID_ALLY_AVOID;
      this.tell(room, op, `the raiders left ${at}: a creep that is not ${owner}'s hit them there. They attacked nobody but ${owner}.`);
      return move();
    }
    if (foes.length === 0) {
      r.quiet[at] = Game.time;
      return move();
    }
    r.found++;
    // Guards too strong for the pair: their cost is the defender's
    // spending, and the raiders go elsewhere.
    const ours = here.reduce((sum, c) => sum + Raid.strength(c), 0);
    const theirs = guards.reduce((sum, c) => sum + Raid.strength(c), 0);
    // Guards that can only strike from next to us are kept at arm's
    // length and shot, as long as we are as quick as they are, unhurt,
    // and shoot more than they heal.
    const shots = here.reduce((sum, c) => sum + Raid.parts(c, "ranged_attack") * 10, 0);
    const mended = foes.reduce((sum, c) => sum + Raid.parts(c, "heal") * 12, 0);
    const kite = guards.length > 0 && guards.every((g) => Raid.parts(g, "ranged_attack") === 0) && here.every((c) => Raid.quick(c) && c.hits >= c.hitsMax * 0.6) && shots > mended;
    if (theirs >= ours * Tuning.SIEGE_RAID_GUARD_SHARE && !kite) {
      for (const g of guards) {
        if (r.counted.includes(g.id)) continue;
        r.theirs += Raid.cost(g);
        r.counted.push(g.id);
      }
      r.avoid[at] = Game.time + Tuning.SIEGE_RAID_AVOID;
      this.set(room, op, "raid", `${at} is guarded too strongly; going elsewhere. ${owner} has lost or spent about ${r.theirs} energy, we ${op.spent}`);
      return move();
    }
    // One target at a time, never an area attack: other players' creeps
    // may stand beside it.
    for (const c of here) {
      delete c.memory.task;
      const target = Raid.pick(c, foes);
      if (!target) continue;
      const range = c.pos.getRangeTo(target);
      if (range <= 3 && c.rangedAttack(target) === OK) r.last[c.name] = { id: target.id, cost: Raid.cost(target), room: at };
      const close = guards.filter((g) => c.pos.getRangeTo(g) <= 2);
      if (close.length > 0) {
        const terrain = there.getTerrain();
        const step = Raid.away(c.pos, guards.map((g) => g.pos), (x, y) => terrain.get(x, y) === TERRAIN_MASK_WALL);
        if (step) c.move(step as DirectionConstant);
      } else if (range > 3) c.moveTo(target, { range: 3, maxRooms: 1 });
    }
    if (op.why.indexOf(at) < 0) this.set(room, op, "raid", `raiding ${at}: ${foes.length} of ${owner}'s creeps there. ${owner} has lost or spent about ${r.theirs} energy, we ${op.spent}`);
  }

  // Goal "claim", the room beaten and in sight (Hold.ts): is it free,
  // is its owner rebuilding, or is there nothing to do but wait?
  private watch(room: string, op: Op, home: string): void {
    const seen = Game.rooms[room];
    const c = seen?.controller;
    if (!seen || !c) return this.set(room, op, "scout", "looking again");
    if (!c.owner) {
      this.tell(room, op, `the room has no owner any more: its controller is free${c.reservation ? `, though reserved by ${c.reservation.username}` : ""}. It is off the siege list; claiming it is your decision.`);
      delete Memory.siege!.targets[room];
      return this.set(room, op, "leave", "the goal is met: the controller is free");
    }
    const owner = c.owner.username;
    const builders = seen.find(FIND_HOSTILE_CREEPS).filter((x) => x.owner.username === owner);
    const sites = seen.find(FIND_HOSTILE_CONSTRUCTION_SITES).filter((x) => x.owner.username === owner);
    const free = Math.round(Hold.ticksToFree(c.level, c.ticksToDowngrade ?? 0));
    const energy = Game.rooms[home]?.energyCapacityAvailable ?? 0;
    const budget = op.budget ?? (op.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS;
    if ((builders.length > 0 || sites.length > 0) && energy >= 500 && (budget === 0 || op.spent < budget) && !this.spare(home)) {
      this.tell(room, op, `${owner} is rebuilding there (${builders.length} creep(s), ${sites.length} building site(s)). A pair goes back to stop it.`);
      op.quiet = 0;
      return this.set(room, op, "hold", `${owner} is rebuilding: ${builders.length} creep(s), ${sites.length} site(s)`);
    }
    op.retry = Game.time + Tuning.SIEGE_HOLD_LOOK_TICKS;
    this.set(room, op, "wait", `beaten: no tower or spawn. Level ${c.level}; with nobody upgrading, its controller is free in about ${free} ticks. Looking again at tick ${op.retry}`);
  }

  // A pair in the beaten room: the owner's creeps are shot, one target
  // at a time, and its building sites walked over, which removes them.
  private hold(room: string, op: Op, home: string, pair: Creep[]): void {
    const key = `siege:${room}:raid`;
    ColonyStore.withdraw(home, `siege:${room}:scout`);
    if (ColonyStore.of(home).threat >= 2) return this.set(room, op, "leave", `${home} is under attack and comes first`);
    const seen = Game.rooms[room];
    const c = seen?.controller;
    if (seen && c && !c.owner) return this.watch(room, op, home);
    // A tower or spawn standing again, or safe mode: judged afresh.
    if (seen && Game.time % 10 === 0) {
      const facts = SiegeScan.scan(seen);
      if (facts.safeMode > 0 || facts.map.vital.some((v) => v.type === STRUCTURE_TOWER || v.type === STRUCTURE_SPAWN)) {
        ColonyStore.withdraw(home, key);
        return this.set(room, op, "scout", "a tower or spawn stands there again, or safe mode runs");
      }
    }
    const done = (op.quiet ?? 0) >= Tuning.SIEGE_HOLD_QUIET_TICKS;
    if (done || this.spare(home)) ColonyStore.withdraw(home, key);
    else ColonyStore.request(home, { key, role: "siege", kind: "siegeRaid", want: Tuning.SIEGE_RAID_CREEPS, priority: Tuning.SIEGE_SPAWN_PRIORITY, fullOnly: true, memory: { siege: room }, by: this.label, reason: `stopping the rebuilding of ${room}, named by the owner` });
    if (done) {
      this.goHome(room, op, pair);
      if (pair.length === 0) {
        op.retry = Game.time + Tuning.SIEGE_HOLD_LOOK_TICKS;
        this.set(room, op, "wait", `nothing is being rebuilt there now. Looking again at tick ${op.retry}`);
      }
      return;
    }
    const here = pair.filter((x) => x.pos.roomName === room);
    for (const x of pair) if (x.pos.roomName !== room) this.send(x, room, `stopping the rebuilding of ${room}`);
    if (!seen || !c || here.length === 0) return;
    const owner = c.owner!.username;
    const foes = seen.find(FIND_HOSTILE_CREEPS).filter((x) => x.owner.username === owner);
    const sites = seen.find(FIND_HOSTILE_CONSTRUCTION_SITES).filter((x) => x.owner.username === owner);
    op.quiet = foes.length + sites.length === 0 ? (op.quiet ?? 0) + 1 : 0;
    for (const x of here) {
      delete x.memory.task;
      if (x.hits < x.hitsMax && x.body.some((p) => p.type === HEAL && p.hits > 0)) x.heal(x);
      const target = Raid.pick(x, foes);
      if (target) {
        const range = x.pos.getRangeTo(target);
        if (range <= 3) x.rangedAttack(target);
        // Kept at three tiles from anything that can hit back.
        if (range > 3) x.moveTo(target, { range: 3, maxRooms: 1 });
        else if (range < 3 && Raid.armed(target)) {
          const terrain = seen.getTerrain();
          const step = Raid.away(x.pos, [target.pos], (px, py) => terrain.get(px, py) === TERRAIN_MASK_WALL);
          if (step) x.move(step as DirectionConstant);
        }
        continue;
      }
      const site = [...sites].sort((p, q) => x.pos.getRangeTo(p) - x.pos.getRangeTo(q))[0];
      if (site) x.moveTo(site, { range: 0, maxRooms: 1 });
      else if (x.pos.x < 2 || x.pos.x > 47 || x.pos.y < 2 || x.pos.y > 47) x.moveTo(new RoomPosition(25, 25, room), { range: 20, maxRooms: 1 });
    }
  }

  // War of attrition. A probe of TOUGH shows whether the towers fire at
  // the border and how many; then bouncers stand on the exit tile for as
  // long as the defender keeps paying for it.
  private attrit(room: string, op: Op, home: string, bouncers: Creep[]): void {
    const a = op.attr;
    if (!a) return this.set(room, op, "scout", "looking again");
    const probeKey = `siege:${room}:probe`;
    const bounceKey = `siege:${room}:bounce`;
    ColonyStore.withdraw(home, `siege:${room}:scout`);
    if (ColonyStore.of(home).threat >= 2) return this.set(room, op, "leave", `${home} is under attack and comes first`);
    const tile = { x: a.x, y: a.y };
    const mirror = Attrition.mirror(tile);
    const target = Game.rooms[room];
    let onTile = 0;
    for (const c of bouncers) {
      const heals = c.body.some((p) => p.type === HEAL && p.hits > 0);
      if (heals && c.hits < c.hitsMax) c.heal(c);
      // A volley shows as hits lost since the last tick: each one cost
      // the defender 10 energy a tower. Counted low when healing hides it.
      const before = a.last[c.name];
      if (a.phase === "run" && before !== undefined && c.hits < before) a.theirs += a.towers * 10;
      a.last[c.name] = c.hits;
      const onEdge = c.pos.x === 0 || c.pos.x === 49 || c.pos.y === 0 || c.pos.y === 49;
      const here = c.pos.roomName === room && c.pos.x === tile.x && c.pos.y === tile.y;
      const there = c.pos.roomName === a.next && c.pos.x === mirror.x && c.pos.y === mirror.y;
      if (here || there) {
        // Standing still is the whole trick: the border moves it.
        delete c.memory.task;
        if (here) onTile++;
        // Hurt more than it heals: step off next door and mend first.
        if (there && heals && c.hits < c.hitsMax * 0.5) c.moveTo(new RoomPosition(25, 25, a.next), { range: 15, maxRooms: 1 });
      } else if (c.pos.roomName === a.next) {
        delete c.memory.task;
        // To the tile beside the crossing first, and never along the
        // border row: a path there carried three probes over at the
        // wrong tile, deep in the towers' reach, where one volley
        // killed each (and the bounce was judged by that).
        const inner = { x: mirror.x === 0 ? 1 : mirror.x === 49 ? 48 : mirror.x, y: mirror.y === 0 ? 1 : mirror.y === 49 ? 48 : mirror.y };
        const beside = Math.max(Math.abs(c.pos.x - mirror.x), Math.abs(c.pos.y - mirror.y)) <= 1;
        const offEdges = (_name: string, costs: CostMatrix): CostMatrix => {
          for (let i = 0; i < 50; i++) for (const [x, y] of [[i, 0], [i, 49], [0, i], [49, i]]) costs.set(x, y, 255);
          return costs;
        };
        if (heals && c.hits < c.hitsMax * 0.9) {
          if (onEdge) c.moveTo(new RoomPosition(25, 25, a.next), { range: 15, maxRooms: 1 });
        } else if (beside && !onEdge) c.moveTo(new RoomPosition(mirror.x, mirror.y, a.next), { range: 0, maxRooms: 1 });
        else {
          // The step itself is checked as well: five more probes were
          // carried over from the border row in practice.
          const to = new RoomPosition(inner.x, inner.y, a.next);
          const step = typeof c.room.findPath === "function" ? c.room.findPath(c.pos, to, { range: 0, maxRooms: 1, costCallback: offEdges })[0] : undefined;
          if (!step) c.moveTo(to, { range: 0, maxRooms: 1, costCallback: offEdges });
          else if (step.x >= 1 && step.x <= 48 && step.y >= 1 && step.y <= 48) c.move(step.direction);
          else {
            const x = Math.max(1, Math.min(48, step.x));
            const y = Math.max(1, Math.min(48, step.y));
            if (x !== c.pos.x || y !== c.pos.y) c.move(c.pos.getDirectionTo(x, y));
          }
        }
      } else if (c.pos.roomName === room) {
        delete c.memory.task;
        // Over at the wrong tile: standing still, the border takes it
        // back. Only a creep that got further in walks.
        if (!onEdge) c.moveTo(new RoomPosition(tile.x, tile.y, room), { range: 0, maxRooms: 1 });
      } else this.send(c, a.next, `to the border of ${room}`);
    }
    // A bouncer gone with life left was killed.
    a.life ??= {};
    for (const c of bouncers) a.life[c.name] = c.ticksToLive ?? 1500;
    for (const name of Object.keys(a.life)) {
      if (Game.creeps[name]) continue;
      if (a.phase === "run" && a.life[name] > 100) a.died = (a.died ?? 0) + 1;
      delete a.life[name];
    }
    for (const name of Object.keys(a.last)) if (!Game.creeps[name]) delete a.last[name];
    if (onTile > 0) {
      a.arrived = true;
      a.onStation++;
    }

    const no = this.spare(home);
    const energy = Game.rooms[home]?.energyCapacityAvailable ?? 0;
    const walk = this.travelTicks(home, room);
    const giveUp = (why: string): void => {
      ColonyStore.withdraw(home, probeKey);
      ColonyStore.withdraw(home, bounceKey);
      a.phase = "probe";
      delete a.arrived;
      this.set(room, op, "leave", why);
      this.tell(room, op, `wearing down ended. ${why}. The towers spent about ${a.theirs} energy on it, we ${op.spent}.`);
    };

    if (a.phase === "probe") {
      const wish = { role: "siege" as const, want: 1, priority: Tuning.SIEGE_SPAWN_PRIORITY, memory: { siege: room }, by: this.label };
      if (no) ColonyStore.withdraw(home, probeKey);
      else ColonyStore.request(home, { ...wish, key: probeKey, kind: `siegeBounce_${a.probe}_0_1`, reason: `a probe of TOUGH for the border of ${room}` });
      const probe = bouncers[0];
      if (onTile > 0) a.passes++;
      let fired: number | undefined;
      if (probe && probe.hits < probe.hitsMax) fired = probe.hitsMax - probe.hits;
      else if (!probe && a.arrived) fired = a.damage; // it died there: a full volley at least
      if (fired === undefined) {
        if (a.passes >= Tuning.SIEGE_ATTRITION_PROBE_PASSES) giveUp("the defender does not fire at a creep on its border, so there is nothing to wear down");
        else if (!a.arrived && Game.time - op.since > Tuning.SIEGE_GATHER_TICKS) giveUp(no ?? "no probe could be made from spare spawn time");
        return;
      }
      // What it lost shows how many towers fire. Size the bouncer for that.
      const per = a.damage / Math.max(1, a.towers);
      const damage = Math.max(fired, per);
      const firing = Math.max(1, Math.min(a.towers, Math.round(damage / per)));
      const body = Attrition.body(damage, firing, energy, walk);
      ColonyStore.withdraw(home, probeKey);
      if (!body || body.ratio < Tuning.SIEGE_ATTRITION_RATIO) return giveUp(`the towers fire, but no body of ${energy} energy makes them spend ${Tuning.SIEGE_ATTRITION_RATIO} for each 1 of ours`);
      Object.assign(a, { phase: "run", damage, towers: firing, body: [body.tough, body.heal, body.move], mark: Game.time, markTheirs: a.theirs, onStation: 0, theirs0: a.theirs, died: 0 });
      this.set(room, op, "attrit", `${firing} tower${firing === 1 ? "" : "s"} fire${firing === 1 ? "s" : ""} at the border. Bouncing ${Attrition.text(body)} at ${tile.x},${tile.y}: about ${body.ratio.toFixed(1)} of their energy for each 1 of ours`);
      this.tell(room, op, `wearing down started. ${op.why}.`);
      return;
    }

    if (no) ColonyStore.withdraw(home, bounceKey);
    else
      ColonyStore.request(home, {
        key: bounceKey,
        role: "siege",
        kind: `siegeBounce_${a.body[0]}_${a.body[1]}_${a.body[2]}`,
        want: Tuning.SIEGE_ATTRITION_CREEPS,
        priority: Tuning.SIEGE_SPAWN_PRIORITY,
        fullOnly: true,
        lead: walk + 150,
        memory: { siege: room },
        by: this.label,
        reason: `wearing down the towers of ${room}, named by the owner`,
      });
    // The trade, judged on bouncers that died before their time: a
    // bouncer is meant to outlive the fire and pay for itself over its
    // whole life. In self-play they died eight times sooner than planned
    // and the bounce ran on at 6 of our energy for each 1 of the
    // defender's until the budget was nearly gone.
    const each = a.body[0] * 10 + a.body[1] * 250 + a.body[2] * 50;
    const paid = a.theirs - (a.theirs0 ?? 0);
    if ((a.died ?? 0) >= 2 && paid < (a.died ?? 0) * each * Tuning.SIEGE_ATTRITION_RATIO) {
      op.noAttrit = { at: Game.time, until: Game.time + Tuning.SIEGE_DRAIN_AGAIN_TICKS, why: `${a.died} bouncers were killed for about ${paid} of the defender's energy` };
      return giveUp(`wearing down costs more than it takes: ${a.died} bouncers of ${each} energy were killed, and the towers spent about ${paid} on them`);
    }
    if (Game.time - a.mark < Tuning.SIEGE_ATTRITION_WINDOW || !(target || bouncers.length === 0)) return;
    // Once a window: does the defender still pay, and can we go in now?
    const spent = a.theirs - a.markTheirs;
    const stood = a.onStation;
    Object.assign(a, { mark: Game.time, markTheirs: a.theirs, onStation: 0 });
    if (stood >= Tuning.SIEGE_ATTRITION_WINDOW / 5 && spent < Tuning.SIEGE_ATTRITION_MIN_SPEND) return giveUp(`the defender stopped paying: its towers spent ${spent} energy in the last ${Tuning.SIEGE_ATTRITION_WINDOW} ticks`);
    if (stood === 0 && bouncers.length === 0 && Game.time - op.since > Tuning.SIEGE_GATHER_TICKS) return giveUp(no ?? "no bouncer could be made from spare spawn time");
    // Can we go in now, or drain standing? The same choice as at first.
    if (target) return this.choose(room, op, home, SiegeScan.scan(target));
    this.set(room, op, "attrit", `bouncing at ${tile.x},${tile.y}: the towers have spent about ${a.theirs} energy on it, we ${op.spent}`);
  }

  // Whether one creep can walk from the room's edge to the squad on
  // its own: the towers' fire on the way, taken at its mean of 375 a
  // tower a tick, must leave it more than half its hits.
  private safeAlone(creep: Creep, target: Room | undefined, inside: Creep[]): boolean {
    if (!target || inside.length < 2) return false;
    const towers = target.find(FIND_STRUCTURES).filter((s) => s.structureType === STRUCTURE_TOWER && !(s as StructureTower).my && (s as StructureTower).store.getUsedCapacity(RESOURCE_ENERGY) >= 10).length;
    if (towers === 0) return true;
    const steps = Math.min(...inside.map((c) => Math.min(c.pos.x, 49 - c.pos.x, c.pos.y, 49 - c.pos.y))) + 10;
    return towers * 375 * steps < creep.hits / 2;
  }

  // Leaving under fire: while more than one creep is still inside the
  // target room, the squad walks to where it came in as a group and
  // keeps healing. Returns the creeps that are free to walk home.
  private cover(room: string, op: Op, all: Creep[]): Creep[] {
    const target = Game.rooms[room];
    const at = op.entry ?? op.plan?.retreat;
    // A creep that has reached the way out walks home and is not called
    // back: it carries its travel task from then on.
    const held = all.filter((c) => c.body.length > 1 && c.pos.roomName === room && c.memory.task?.t !== "travel" && Math.max(Math.abs(c.pos.x - (at?.x ?? c.pos.x)), Math.abs(c.pos.y - (at?.y ?? c.pos.y))) > 2);
    // Healers stay at the way out until every creep that cannot heal has
    // reached it. They used to walk home as they arrived, and the last
    // creep came out alone: five of eleven deaths in four practice runs.
    // A creep right behind a healer that has arrived has arrived too:
    // behind a one-tile gap by the border the healers fill every tile
    // within reach of the way out, and the creep they wait for could
    // never get there.
    if (Tuning.SIEGE_COVER_WAY_OUT) {
      const arrived = all.filter((c) => c.pos.roomName === room && SiegeProcess.plainHealer(c) && !held.includes(c));
      // So has one behind a healer that stands behind such a healer, and
      // so on: with five healers the queue at the gap is longer than one.
      for (let grown = true; grown; ) {
        grown = false;
        for (const h of held) {
          if (!SiegeProcess.plainHealer(h) || arrived.includes(h) || !arrived.some((a) => a.pos.isNearTo(h.pos))) continue;
          arrived.push(h);
          grown = true;
        }
      }
      for (const c of [...held]) if (!SiegeProcess.plainHealer(c) && arrived.some((h) => h.pos.isNearTo(c.pos))) held.splice(held.indexOf(c), 1);
    }
    if (Tuning.SIEGE_COVER_WAY_OUT && held.some((c) => !SiegeProcess.plainHealer(c))) {
      for (const c of all) if (c.body.length > 1 && c.pos.roomName === room && c.memory.task?.t !== "travel" && SiegeProcess.plainHealer(c) && !held.includes(c)) held.push(c);
    }
    if (!target || !at || !op.brain || held.length < 2) return all;
    // The strict order out is for boosted squads: unboosted ones leave
    // under light fire or not at all, and two battle-model tests of
    // theirs lose a creep with it.
    const plan: SquadPlan = { ways: [], retreat: at, tight: !!op.tier };
    op.brain.retreating ??= op.why;
    const facts = SiegeScan.scan(target);
    const hostiles = target.find(FIND_HOSTILE_CREEPS).filter((c) => !SiegeTargets.friend(c.owner.username));
    const orders = SquadBrain.policy(plan, op.brain)(SiegeAdapter.battle(target, held, hostiles, facts.map), 1);
    SiegeAdapter.applyAll(held, orders, op.shoot ? EntryScore.safeGround(facts.map) : undefined);
    return all.filter((c) => !held.includes(c));
  }

  private static plainHealer(c: Creep): boolean {
    return c.body.some((p) => p.type === HEAL) && !c.body.some((p) => p.type === WORK || p.type === RANGED_ATTACK || p.type === ATTACK);
  }

  // The room before the target on the way there.
  private stagingRoom(home: string, room: string): string {
    const route = Game.map.findRoute(home, room);
    if (!Array.isArray(route) || route.length < 2) return home;
    return route[route.length - 2].room;
  }

  private goHome(room: string, op: Op, creeps: Creep[]): void {
    const home = op.home;
    if (!home) return;
    // A squad that kept out of the ramparts' reach leaves the same way.
    const target = op.shoot && op.entry ? Game.rooms[room] : undefined;
    const safe = target && creeps.some((c) => c.pos.roomName === room) ? EntryScore.safeGround(SiegeScan.scan(target).map) : undefined;
    for (const c of creeps) {
      if (safe && op.entry && c.pos.roomName === room && Math.max(Math.abs(c.pos.x - op.entry.x), Math.abs(c.pos.y - op.entry.y)) > 1) {
        const step = SiegeAdapter.safeStep(c, op.entry, safe);
        if (step !== undefined) {
          delete c.memory.task;
          if (step > 0) c.move(step as DirectionConstant);
          continue;
        }
      }
      if (c.pos.roomName !== home) {
        this.send(c, home, `the siege of ${room} is over: ${op.why}`);
        continue;
      }
      const spawn = this.spawnIn(home);
      if (!spawn) continue;
      delete c.memory.task;
      // Half the compounds come back if the labs take the boosts off first.
      if (c.memory.boosted && SiegeBoosts.service.ready(home) && SiegeBoosts.service.unboost(c) === "working") continue;
      delete c.memory.boosted;
      if (spawn.recycleCreep(c) === ERR_NOT_IN_RANGE) c.moveTo(spawn, { reusePath: 10, range: 1 });
    }
  }

  // Waiting next door is not being helpless: healers mend whoever of
  // ours is hurt, and ranged fighters shoot a creep of the target's
  // owner that comes into reach. Nobody else's creep is shot.
  private guard(room: string, creeps: Creep[]): void {
    const owner = SiegeTargets.ownerOf(room);
    for (const c of creeps) {
      if (c.pos.roomName === room) continue;
      let healedFar = false;
      if (c.body.some((p) => p.type === HEAL && p.hits > 0)) {
        const hurt = creeps.filter((o) => o.hits < o.hitsMax && o.pos.roomName === c.pos.roomName && c.pos.getRangeTo(o) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
        if (hurt && c.pos.getRangeTo(hurt) <= 1) c.heal(hurt);
        else if (hurt) healedFar = c.rangedHeal(hurt) === OK;
      }
      if (owner === undefined || healedFar || !c.body.some((p) => p.type === RANGED_ATTACK && p.hits > 0)) continue;
      const foe = c.room
        .find(FIND_HOSTILE_CREEPS)
        .filter((f) => f.owner.username === owner && c.pos.getRangeTo(f) <= 3)
        .sort((a, b) => a.hits - b.hits)[0];
      if (foe) c.rangedAttack(foe);
    }
  }

  // Everybody out of the target and into the room where the squad met,
  // off its edge tiles. The way in is planned afresh afterwards.
  private holdOut(room: string, op: Op, home: string | undefined, all: Creep[], why: string): void {
    const stage = op.stage ?? (home && home !== room ? this.stagingRoom(home, room) : home) ?? room;
    for (const c of all) if (c.pos.roomName !== stage || c.pos.x < 2 || c.pos.x > 47 || c.pos.y < 2 || c.pos.y > 47) c.memory.task = { t: "travel", id: "", room: stage, x: 25, y: 25, by: this.label, why: `out of ${room}: ${why}` };
    this.guard(room, all);
    if (op.state === "march") this.set(room, op, "fight", why);
    else op.why = why;
    delete op.plan;
    delete op.brain;
    delete op.entry;
  }

  // Denying the safe mode (SafeModeBlock.ts). Once the squad has formed
  // up inside and holds the towers' attention, one CLAIM creep walks to
  // the controller and attacks it. Made last, because CLAIM lives 600
  // ticks, and again only when the 1,000 ticks are about to run out.
  // Whether the safe mode can and need be blocked, judged with the room
  // in sight: a safe mode in hand, and a tile next to the controller
  // that can be walked to from outside.
  private planBlock(room: string, op: Op, home: string): void {
    const target = Game.rooms[room];
    const c = target?.controller;
    if (!c) return;
    const energy = Game.rooms[home]?.energyCapacityAvailable ?? 0;
    const lead = this.travelTicks(home, room) + 150;
    const tile = Tuning.SIEGE_BLOCK_SAFE_MODE && energy >= BLOCK.MIN_ENERGY && lead < BLOCK.LIFE - 100 && SafeModeBlock.worth(c, Tuning.SIEGE_WORKING_TICKS) ? SafeModeBlock.tile(SiegeScan.scan(target).map, c.pos) : undefined;
    op.block = tile ? { x: tile.x, y: tile.y } : { x: 0, y: 0, no: true };
  }

  // Returns true while a blocker is wanted and not yet next door.
  private block(room: string, op: Op, home: string, all: Creep[]): boolean {
    const key = `siege:${room}:block`;
    const blockers = all.filter((c) => /:block$/.test(c.memory.req ?? ""));
    const target = Game.rooms[room];
    const c = target?.controller;
    if (c && (c.upgradeBlocked ?? 0) > 0 && op.block) op.block.until = Game.time + c.upgradeBlocked;
    if (c && !op.block) this.planBlock(room, op, home);
    const b = op.block;
    const formed = op.state === "fight" && op.formed === op.since;
    const lead = this.travelTicks(home, room) + 150;
    const due = b !== undefined && !b.no && op.mode !== "drain" && (b.until ?? 0) - Game.time < lead && !this.spare(home);
    if (due) ColonyStore.request(home, { key, role: "siege", kind: "siegeBlock", want: 1, priority: Tuning.SIEGE_SPAWN_PRIORITY, fullOnly: true, memory: { siege: room }, by: this.label, reason: `blocking the safe mode of ${room}, named by the owner` });
    else ColonyStore.withdraw(home, key);
    if (due && b && !b.asked) {
      b.asked = true;
      this.tell(room, op, "its controller can be walked up to, and it has a safe mode in hand. A creep with CLAIM goes with the squad to block that safe mode.");
    }
    if (!b || b.no) {
      this.goHome(room, op, blockers);
      return false;
    }
    const stage = op.stage ?? home;
    const waitFor = due && !blockers.some((creep) => creep.pos.roomName === stage || creep.pos.roomName === room);
    // Alone in the room it is the towers' only target: when the squad
    // walks out, it walks out too, and comes back in with the squad.
    const out = op.state !== "fight" || !!op.brain?.retreating;
    for (const creep of blockers) {
      if (creep.pos.roomName === room && out) {
        this.send(creep, stage, `leaving ${room} with the squad`);
        continue;
      }
      if (creep.pos.roomName !== room) {
        // Waits next door until the squad is inside.
        if (formed) this.send(creep, room, `to the controller of ${room}, to block its safe mode`);
        else this.send(creep, op.stage ?? home, `waiting for the squad to be inside ${room}`);
        continue;
      }
      if (!c) continue;
      delete creep.memory.task;
      if (!creep.pos.isNearTo(c)) {
        creep.moveTo(new RoomPosition(b.x, b.y, room), { range: 0, maxRooms: 1, reusePath: 5 });
        continue;
      }
      if ((b.until ?? 0) > Game.time + 1) continue;
      if (creep.attackController(c) === OK) {
        b.until = Game.time + BLOCK.TICKS;
        this.tell(room, op, `its safe mode is blocked for ${BLOCK.TICKS} ticks: our creep reached the controller.`);
      }
    }
    return waitFor;
  }

  private fight(room: string, op: Op, home: string, fighters: Creep[]): void {
    const budget = op.budget ?? (op.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS;
    const no = this.spare(home);
    this.wishes(room, op, !no && op.spent < budget);
    if (ColonyStore.of(home).threat >= 2) return this.set(room, op, "leave", `${home} is under attack and comes first`);
    if (fighters.length === 0) return this.set(room, op, "leave", op.spent >= budget ? "the budget is spent" : "no creep of the squad is left");

    const target = Game.rooms[room];
    const inside = fighters.filter((c) => c.pos.roomName === room);
    const outside = fighters.filter((c) => c.pos.roomName !== room);
    const need = this.travelTicks(home, room) + 50;
    // Creeps near their end walk home to be taken apart.
    for (const c of fighters) if ((c.ticksToLive ?? 1500) < need) this.send(c, home, "too old for the fight: going home to be taken apart");
    // Nobody walks in alone under fire it cannot take. Those outside
    // wait where the squad met, until the walk to the squad is safe for
    // one creep, or a healer and another creep can go together.
    const stage = op.stage ?? home;
    const waiting = outside.filter((c) => (c.ticksToLive ?? 1500) >= need);
    const heals = (c: Creep): boolean => c.body.some((p) => p.type === HEAL);
    const pair = waiting.filter((c) => c.pos.roomName === stage).length >= 2 && waiting.some((c) => c.pos.roomName === stage && heals(c));
    // With no squad inside to join, only a whole squad goes in.
    const size = (op.squad?.w ?? 0) + (op.squad?.h ?? 0) + (op.squad?.r ?? 0);
    const whole = inside.length === 0 && waiting.filter((c) => c.pos.roomName === stage).length >= size;
    // With nobody inside, the squad crosses the border where the walk to
    // its wall is shortest. Later creeps come in where the squad did.
    const sideToStage = Object.entries(Game.map.describeExits(room) ?? {}).find(([, name]) => name === stage)?.[0];
    const door = inside.length === 0 && !op.entry && sideToStage ? op.doors?.[Number(sideToStage)] : undefined;
    if (door) op.aim = op.aims?.[Number(sideToStage)];
    this.boostAll(op, home, waiting);
    for (const c of waiting) {
      if (!this.fit(op, c)) continue; // still at the labs
      if (c.pos.roomName !== stage && c.memory.task?.room !== room) this.send(c, stage, `joining the squad for ${room}`);
      else if (c.pos.roomName === stage && (pair || whole || Game.time - op.since < 5 || this.safeAlone(c, target, inside))) this.send(c, room, `going into ${room} to join the squad`, door);
    }
    // Nobody of the squad is inside any more: those next door wait for a
    // whole squad, for a limited time, then the siege is given up for now.
    // Creeps on their way in count as absent too: where the way cannot
    // be walked they would be on their way for ever, and be replaced as
    // they die of age until the budget is gone (seen in self-play, with
    // the squad meeting at home). The limit allows for the walk.
    if (inside.length === 0 && Game.time - op.since >= 5) {
      op.alone ??= Game.time;
      const limit = Math.max(Tuning.SIEGE_STAGING_WAIT, this.travelTicks(stage, room) * Tuning.SIEGE_MARCH_FACTOR);
      if (Game.time - op.alone > limit) {
        // Nobody of this entry was ever inside: the way is shut.
        if (op.arrived?.since !== op.since) {
          op.unmet = (op.unmet ?? 0) + 1;
          this.tell(room, op, `nobody of the squad reached the room within ${limit} ticks of setting out from ${stage}: the way cannot be walked, it seems. Those left come home.`);
          return this.set(room, op, "leave", `nobody reached the room within ${limit} ticks`);
        }
        this.tell(room, op, `the squad is gone from the room and no whole squad gathered next door in ${limit} ticks. Those left come home.`);
        return this.set(room, op, "leave", "no whole squad could be gathered again");
      }
    } else delete op.alone;
    if (!target || inside.length === 0) return;

    // A joint siege is the ally's fight too. Once its creeps were seen
    // in the room and then none for a while, it has pulled out: so do we,
    // and the room leaves the list, since going on alone was not agreed.
    const mate = SiegeTargets.all()[room];
    if (mate?.goal === "ally") {
      const there = target.find(FIND_HOSTILE_CREEPS).filter((c) => SiegeTargets.friend(c.owner.username)).length;
      if (there > 0) op.mate = { seen: Math.max(op.mate?.seen ?? 0, there), last: Game.time };
      else if (op.mate && Game.time - op.mate.last >= Tuning.SIEGE_ALLY_GONE_TICKS) {
        this.tell(room, op, `no creep of ${mate.ally ?? "the ally"} has been in the room for ${Tuning.SIEGE_ALLY_GONE_TICKS} ticks (${op.mate.seen} at most before). The squad comes home and the room is off the siege list; name it again to go on.`);
        delete Memory.siege!.targets[room];
        return this.set(room, op, "leave", "the ally has left the room");
      }
    }
    const facts = SiegeScan.scan(target);
    // What comes out to meet the squad is remembered: a defender who
    // makes its fighters only when the wall is touched is not in sight at
    // the next look, and the same squad would be sent into it again.
    const force = (facts.map.melee ?? 0) + (facts.map.shots ?? 0);
    if (force > 0 && force > (op.met?.force ?? 0)) op.met = { at: Game.time, force, armed: facts.map.armed ?? 0, melee: facts.map.melee ?? 0, shots: facts.map.shots ?? 0, sortie: facts.map.sortie ?? 0, units: facts.defenders.slice(0, 6).map((u) => ({ ...u })) };
    if (facts.safeMode > 0) {
      this.tell(room, op, `safe mode started there (${facts.safeMode} ticks). The squad is leaving.`);
      return this.set(room, op, "leave", "safe mode started");
    }
    const active = inside.filter((c) => (c.ticksToLive ?? 1500) >= need);
    for (const c of active) delete c.memory.task;
    if (active.length === 0) return;
    // Where the squad came in is its way out, whatever it breaks later.
    op.entry ??= { x: Math.max(1, Math.min(48, active[0].pos.x)), y: Math.max(1, Math.min(48, active[0].pos.y)) };
    const hostiles = target.find(FIND_HOSTILE_CREEPS).filter((c) => !SiegeTargets.friend(c.owner.username));

    // Form up first. Creeps cross a border one by one, and a tired one
    // is thrown back and forth for a few ticks; whoever is in goes to a
    // tile of its own off the crossing and away from the wall
    // (FormUp.ts), healing, until the rest of the first group is in and
    // everybody stands on its tile.
    if (op.formed !== op.since && op.mode !== "drain") {
      const coming = waiting.filter((c) => this.fit(op, c) && (c.pos.roomName === stage || c.memory.task?.room === room)).length;
      const edge = active.some((c) => c.pos.x === 0 || c.pos.x === 49 || c.pos.y === 0 || c.pos.y === 49);
      // Counted from the first creep inside, not from when the squad set
      // out: the walk through the room next door can take as long.
      if (op.arrived?.since !== op.since) op.arrived = { since: op.since, at: Game.time };
      if (op.form?.since !== op.since) op.form = { since: op.since, tiles: FormUp.tiles(facts.map, op.entry, Math.max(size, active.length + coming)), who: {} };
      const placed = FormUp.step(op.form, active, op.entry, room, facts.map);
      if ((coming > 0 || edge || !placed) && Game.time - op.arrived.at < Tuning.SIEGE_FORM_UP_TICKS) {
        for (const c of active) {
          if (!c.body.some((p) => p.type === HEAL)) continue;
          const hurt = active.filter((o) => o.hits < o.hitsMax && c.pos.getRangeTo(o) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
          if (hurt) c.pos.getRangeTo(hurt) <= 1 ? c.heal(hurt) : c.rangedHeal(hurt);
        }
        return;
      }
      op.formed = op.since;
    }

    // Where to break in next. Vital buildings that can be reached are
    // taken before any further wall.
    const goalLeft = facts.map.vital.filter((v) => v.type === STRUCTURE_TOWER || v.type === STRUCTURE_SPAWN);
    if (goalLeft.length === 0) {
      if (SiegeTargets.all()[room]?.goal === "claim") {
        this.tell(room, op, "its towers and spawns are gone. The squad is coming home, and the room is watched until its controller is free.");
        return this.set(room, op, "leave", "no tower or spawn is left; watching the room until its controller is free");
      }
      this.tell(room, op, "its towers and spawns are gone. The squad is coming home.");
      delete Memory.siege!.targets[room];
      return this.set(room, op, "leave", "the goal is met: no tower or spawn is left");
    }
    const arsenal = Arsenal.of(Game.rooms[home]?.energyCapacityAvailable ?? 0, (op.tier ?? 0) as Tier);
    const wreckersIn = active.some((c) => c.body.some((p) => p.type === WORK));
    const draining = op.mode !== undefined && !wreckersIn;
    if (op.mode === "drain") {
      const live = target.find(FIND_STRUCTURES).filter((s) => s.structureType === STRUCTURE_TOWER && (s as StructureTower).store.getUsedCapacity(RESOURCE_ENERGY) >= 10).length;
      if (live === 0) {
        // The towers are empty: is the way in open to wreckers now?
        const spawns = SiegeProcess.freeSpawns(home);
        const silent = { ...facts, map: { ...facts.map, towers: [] } };
        const d = SiegeProcess.decide(silent, Game.rooms[home]?.energyCapacityAvailable ?? 0, Math.min(Tuning.SIEGE_WORKING_TICKS, Math.max(0, 1500 - this.travelTicks(home, room) - 50)), spawns);
        if (!d.go) return this.set(room, op, "leave", `the towers are empty, but ${d.why}`);
        op.mode = "break";
        op.squad = { w: d.squad!.w, h: Math.max(d.squad!.h, op.squad?.h ?? 0), r: d.squad!.r };
        if (d.shoot) op.shoot = true;
        this.forAlly(room, op, silent, Game.rooms[home]?.energyCapacityAvailable ?? 0, (op.tier ?? 0) as Tier);
        op.cost = d.cost;
        op.budget = (op.budget ?? 0) + (d.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS;
        this.tell(room, op, "its towers are empty. The wreckers are being made; the healers stay and keep the towers empty.");
        this.decide(`${room}: the towers are empty; ${d.why}`);
      }
    }
    if (draining) {
      if (!op.plan?.drain) {
        const dp = Drain.plan(facts, arsenal);
        const at = { x: Math.min(47, op.entry.x), y: Math.min(47, op.entry.y) };
        const tiles = dp.tiles ?? op.plan?.drain ?? [at, { x: at.x + 1, y: at.y }, { x: at.x, y: at.y + 1 }, { x: at.x + 1, y: at.y + 1 }];
        op.plan = { ways: [], drain: tiles, retreat: op.entry, minHealers: 1 };
        op.brain = SquadBrain.start();
      }
      const battle = SiegeAdapter.battle(target, active, hostiles, facts.map);
      SiegeAdapter.applyAll(active, SquadBrain.policy(op.plan, op.brain!)(battle, 1), op.plan.shoot && !op.brain!.retreating ? EntryScore.safeGround(facts.map) : undefined);
      // A defender who will not fire cannot be drained.
      const armed = battle.towers.some((t) => (t.energy ?? 0) >= 10);
      const posted = active.every((c) => op.plan!.drain!.some((t) => t.x === c.pos.x && t.y === c.pos.y));
      // Whether they fire is read off the towers' energy: a hit that is
      // healed in the same tick leaves no mark on our creeps.
      const stock = battle.towers.reduce((sum, t) => sum + (t.energy ?? 0), 0);
      // (A tower topped up in the very tick it fires shows no fall; the
      // room's event log does show the shot.)
      const log = typeof target.getEventLog === "function" ? target.getEventLog() : [];
      const shot = log.some((e) => e.event === EVENT_ATTACK && active.some((c) => c.id === (e.data as { targetId?: string }).targetId));
      const fired = shot || (op.fed !== undefined && stock < op.fed.last);
      op.quiet = armed && posted && !fired && (op.brain!.run ?? 0) === 0 && op.mode === "drain" ? (op.quiet ?? 0) + 1 : 0;
      // Towers that are fed as fast as they fire cannot be drained either:
      // the stock is compared with what it was a while ago.
      if (!op.fed || !posted) op.fed = { last: stock, at: Game.time, then: stock };
      op.fed.last = stock;
      const fedBack = op.mode === "drain" && armed && Game.time - op.fed.at >= Tuning.SIEGE_DRAIN_CHECK_TICKS;
      if (fedBack && stock > op.fed.then - Tuning.SIEGE_DRAIN_MIN_FALL) {
        this.tell(room, op, `its towers are refilled about as fast as they fire (${op.fed.then} energy in them ${Game.time - op.fed.at} ticks ago, ${stock} now), so they cannot be drained. The healers are coming home.`);
        delete op.fed;
        op.noDrain = { at: Game.time, until: Game.time + Tuning.SIEGE_DRAIN_AGAIN_TICKS, why: "the towers were refilled as fast as they fired" };
        return this.set(room, op, "leave", "the towers are refilled as fast as they fire, so draining does nothing");
      }
      if (fedBack) op.fed = { last: stock, at: Game.time, then: stock };
      if (op.brain!.retreating) {
        this.tell(room, op, `the healers withdrew: ${op.brain!.retreating}.`);
        this.set(room, op, "leave", op.brain!.retreating);
      } else if (op.quiet >= Tuning.SIEGE_DRAIN_QUIET_TICKS) {
        this.tell(room, op, "its towers hold their fire, so they cannot be drained. The healers are coming home.");
        op.noDrain = { at: Game.time, until: Game.time + Tuning.SIEGE_DRAIN_AGAIN_TICKS, why: "the towers held their fire" };
        this.set(room, op, "leave", "the towers hold their fire, so draining does nothing");
      }
      return;
    }
    if (op.plan?.drain) delete op.plan; // the wreckers are here: from the edge to the wall
    if (!op.plan || op.brain?.done) {
      const entries = EntryScore.entries(facts.map, arsenal);
      const vital = entries.filter((e) => goalLeft.some((v) => v.x === e.x && v.y === e.y));
      // In a joint siege the wall an ally stands at is left to the ally:
      // only three creeps fit at a tile, and two ways in split the defence.
      const guests = SiegeTargets.all()[room]?.goal === "ally" ? target.find(FIND_HOSTILE_CREEPS).filter((c) => SiegeTargets.friend(c.owner.username)) : [];
      const apart = (list: Entry[]): Entry[] => {
        const free = list.filter((e) => !guests.some((g) => Math.max(Math.abs(g.pos.x - e.x), Math.abs(g.pos.y - e.y)) <= 2));
        return free.length > 0 ? free : list;
      };
      const offered = apart(vital.length > 0 ? vital : entries);
      // On entering, the wall the crossing was chosen for comes first.
      const aimed = !op.plan && op.aim ? offered.find((e) => e.x === op.aim!.x && e.y === op.aim!.y) ?? entries.find((e) => e.x === op.aim!.x && e.y === op.aim!.y) : undefined;
      let list = aimed ? [aimed, ...offered.filter((e) => e !== aimed)] : offered;
      // On entering, only a wall the squad can walk to from where it
      // stands. With none, it goes home instead of standing there.
      const lead = fighters.find((c) => c.pos.roomName === room && c.pos.x > 0 && c.pos.x < 49 && c.pos.y > 0 && c.pos.y < 49);
      if (!op.plan && !op.shoot && lead && (op.fallen ?? 0) === 0) {
        const at = list.slice(0, Tuning.SIEGE_APPROACH_CHOICES).findIndex((e) => EntryScore.walkIn(facts.map, e.stand, { x: lead.pos.x, y: lead.pos.y }).length > 0);
        if (at < 0 && list.length > 0) return this.set(room, op, "leave", `no wall can be walked to from ${lead.pos.x},${lead.pos.y}, where the squad came in`);
        if (at > 0) list = list.slice(at);
      }
      const chosen = EntryScore.choose(list);
      if (!chosen.best) return this.set(room, op, "leave", "nothing more can be reached");
      let widening = false;
      let best: Entry = chosen.best;
      let alternative = chosen.alternative;
      // A wall has fallen and the next one lies further in. The way
      // there leads through the gap, one creep behind the other, and in
      // file only two healers stand beside the creep that is hit; the
      // rest heal a third from a distance. In self-play the squad
      // walked seventeen tiles on like that under towers at short
      // range and lost eight of nine. So the walk is judged first, and
      // where it cannot be healed the squad goes home whole.
      if ((op.fallen ?? 0) > 0 && !op.shoot) {
        const each = Arsenal.healing(arsenal.healer, arsenal.tier);
        const soak = (raw: number): number => Math.max(Arsenal.taken(raw, arsenal.wrecker, arsenal.tier), Arsenal.taken(raw, arsenal.healer, arsenal.tier));
        const home = (walk: string): void => {
          op.noWalk = { at: Game.time, until: Game.time + Tuning.SIEGE_MET_TICKS, why: walk };
          delete op.muster;
          this.tell(room, op, `a wall is down, but the squad comes home: ${walk}.`);
          this.set(room, op, "leave", walk);
        };
        // Not even as a block: home at once, nobody goes through the gap.
        const block = SiegeProcess.walkOn(facts.map, active, best, each, true, soak);
        if (block) return home(block);
        // A walk, not the same stand: the whole squad gathers just inside
        // the gap first and walks on from there together (the owner's
        // rule: no squad goes in one at a time). Creeps come through a
        // gap one by one, and the first through would walk on alone.
        const steps = Math.min(...active.map((c) => Math.max(Math.abs(c.pos.x - best.front.x), Math.abs(c.pos.y - best.front.y))));
        if (op.gap && op.mustered !== op.fallen && steps > Tuning.SIEGE_WALK_ON_FREE) {
          const m = this.muster(room, op, active, facts.map, best, target, each);
          if (m === "wait") return;
          op.mustered = op.fallen;
          if (m === "file") {
            // No room to gather, or no time: the walk is judged as the
            // file it will be.
            op.filed = op.fallen;
            const file = SiegeProcess.walkOn(facts.map, active, best, each, false, soak);
            if (file) {
              // In file it cannot be done, as a block it can. A block
              // needs a gap more than one tile wide: the wall beside
              // the gap is broken first (or the gap itself again, where
              // the defender has built it back).
              const wide = Tuning.SIEGE_WIDEN_GAPS ? SiegeProcess.widen(op, EntryScore.entries(facts.map, arsenal, undefined, true), facts.map) : undefined;
              if (wide === undefined) return home(file);
              if (wide === "open") {
                this.decide(`${room}: the gap at ${op.gap.x},${op.gap.y} is ${Tuning.SIEGE_GAP_WIDTH} tiles wide; the squad goes through side by side and walks on to ${best.x},${best.y}`);
              } else {
                this.decide(`${room}: the gap at ${op.gap.x},${op.gap.y} is too narrow to pass together; next to break is the wall beside it at ${wide.x},${wide.y}`);
                best = wide;
                alternative = undefined;
                widening = true;
              }
            }
          } else if (m !== "go") return home(m);
          else this.decide(`${room}: the squad has gathered inside the gap at ${op.gap.x},${op.gap.y} and walks on as a block`);
        }
        delete op.muster;
      }
      op.plan = SiegeProcess.plan(best, alternative, op.entry);
      // Past a fallen wall the squad comes through a gap and walks on
      // under the towers: nobody walks away from the creep behind it.
      if ((op.fallen ?? 0) > 0) op.plan.file = true;
      // A long walk from the border under towers as well: in twelve
      // practice sieges the squad strung out over ten tiles on such a
      // walk and the last creep died alone, out of every healer's reach.
      const squadHere = fighters.filter((c) => c.pos.roomName === room);
      if (!op.shoot && facts.map.towers.length > 0 && squadHere.length > 0 && Math.min(...squadHere.map((c) => Math.max(Math.abs(c.pos.x - best.front.x), Math.abs(c.pos.y - best.front.y)))) > Tuning.SIEGE_LONG_WALK) op.plan.file = true;
      if (op.tier) op.plan.tight = true;
      // Only where the squad goes through in file. Where it gathered
      // inside the gap every creep had its tile, and where the gap is
      // being widened nobody goes through yet.
      // And only for a boosted squad: an unboosted one is let through
      // in file only under light fire, where the few ticks of waiting
      // at the gap cost more than the order gains (a test world's
      // squad of nine needed a second squad with it).
      if ((op.fallen ?? 0) > 0 && op.gap && op.filed === op.fallen && !widening && op.tier) op.plan.gap = { x: op.gap.x, y: op.gap.y };
      op.walled = !best.open;
      op.widening = widening;
      if (op.shoot) {
        // What to shoot down next, from ground out of the defenders' reach.
        const guns = Math.max(1, fighters.filter((c) => c.body.some((p) => p.type === RANGED_ATTACK)).length);
        const lead = fighters.find((c) => c.pos.roomName === room && c.body.some((p) => p.type === RANGED_ATTACK)) ?? fighters.find((c) => c.pos.roomName === room);
        const next = EntryScore.shootNext(facts.map, lead ? { x: lead.pos.x, y: lead.pos.y } : op.entry!, guns);
        if (!next || next.stand.length === 0) return this.set(room, op, "leave", "nothing more can be shot from ground out of the defenders' reach");
        op.plan = { ways: [{ wall: next.target.x * 50 + next.target.y, stand: next.stand, support: next.support }], retreat: op.entry!, minHealers: 1, shoot: true };
      }
      const log = op.brain?.log ?? [];
      op.brain = SquadBrain.start();
      op.brain.log = log;
      this.decide(`${room}: next to break is ${best.open ? "the building" : "the wall"} at ${best.x},${best.y}`);
    }
    const extra = facts.map.vital.filter((v) => op.plan!.ways.some((w) => w.wall === v.x * 50 + v.y));
    const battle = SiegeAdapter.battle(target, active, hostiles, facts.map, extra);
    // A way in whose wall is already gone is dropped, so the brain never
    // looks for a wall that is not there.
    // And once any wall of the plan is gone the room is a different one:
    // what lies behind the hole may now be reached, so the ways in are
    // scored afresh instead of walking on to the second wall of an old plan.
    if (op.plan.ways.some((w) => !battle.ramparts[w.wall])) {
      if (!battle.ramparts[op.plan.ways[0].wall] && !extra.some((v) => v.x * 50 + v.y === op.plan!.ways[0].wall)) {
        op.fallen = (op.fallen ?? 0) + 1;
        if (op.walled) {
          // A wall, not a building: it leaves a gap to go through.
          const gap = { x: Math.floor(op.plan.ways[0].wall / 50), y: op.plan.ways[0].wall % 50 };
          op.gap = gap;
          if (op.gaps?.since !== op.since) op.gaps = { since: op.since, tiles: [] };
          if (!op.gaps.tiles.some((t) => t.x === gap.x && t.y === gap.y)) op.gaps.tiles.push(gap);
        } else op.mustered = op.fallen;
      }
      delete op.plan;
      return;
    }
    if (op.brain!.way >= op.plan.ways.length) op.brain!.way = 0;
    // A wrecker the border has carried back out is still of the squad.
    // (A practice squad's only wrecker stood on an exit tile because the
    // row inside was full; the squad counted none and went home whole.)
    if (fighters.some((c) => c.pos.roomName !== room && (c.ticksToLive ?? 0) > 100 && c.body.some((p) => p.type === WORK && p.hits > 0) && Game.map.getRoomLinearDistance(c.pos.roomName, room) <= 1 && (c.pos.x <= 1 || c.pos.x >= 48 || c.pos.y <= 1 || c.pos.y >= 48))) op.plan.more = true;
    else delete op.plan.more;
    const orders = SquadBrain.policy(op.plan, op.brain!)(battle, 1);
    if (op.widening && !op.brain!.retreating) SiegeProcess.holdAtWall(orders, op.plan);
    SiegeAdapter.applyAll(active, orders, op.plan.shoot ? EntryScore.safeGround(facts.map) : undefined);
    // In a joint siege a healer with nobody of ours to heal heals the
    // ally's creep in its reach that is hurt most.
    if (SiegeTargets.all()[room]?.goal === "ally") {
      const guests = target.find(FIND_HOSTILE_CREEPS).filter((c) => SiegeTargets.friend(c.owner.username) && c.hits < c.hitsMax);
      for (const c of guests.length > 0 ? active : []) {
        if (orders.units[c.id]?.heal || !c.body.some((p) => p.type === HEAL && p.hits > 0)) continue;
        const hurt = guests.filter((g) => c.pos.getRangeTo(g) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
        if (hurt) c.pos.isNearTo(hurt) ? c.heal(hurt) : c.rangedHeal(hurt);
      }
    }
    // What the defender was seen to put back into the wall is kept for
    // later looks at the room.
    if (op.brain!.mended !== undefined) op.mended = { at: Game.time, hits: op.brain!.mended };
    if (op.brain!.retreating) {
      const why = op.brain!.retreating;
      const { again, no } = this.regroup(room, op, home, facts, fighters);
      if (again) {
        this.tell(room, op, `the squad pulled back: ${why}. ${again}`);
        this.set(room, op, "march", `pulled back to heal next door: ${why}`);
      } else {
        // Said in so many words, so a squad sent home whole can be
        // understood afterwards.
        this.tell(room, op, `the squad withdrew: ${why}. No second entry: ${no}.`);
        this.set(room, op, "leave", `${why}; no second entry: ${no}`);
      }
    }
  }

  // A squad that had to pull back is not sent home at once. With what
  // the fight showed (the defenders are in the facts now) the room is
  // judged again. If it can still be done with this squad and a few more
  // creeps, the squad heals next door, is joined by them and goes back
  // in. Once for each siege; else it goes home as before.
  // The wall repair counted from the defender's WORK parts and energy is
  // a ceiling. Once a squad has stood at the wall, what the wall really
  // got back is known, and that counts for as long as the defenders met
  // do. Seen in self-play: a wall that had just fallen was "repaired as
  // fast as it is broken" by that count, and the squad went home.
  private measured(op: Op, facts: SiegeFacts): SiegeFacts {
    if (!op.mended || Game.time - op.mended.at >= Tuning.SIEGE_MET_TICKS) return facts;
    const map = { ...facts.map };
    if (op.mended.hits > 0) map.repair = op.mended.hits;
    else delete map.repair;
    return { ...facts, map };
  }

  private regroup(room: string, op: Op, home: string, seen: SiegeFacts, fighters: Creep[]): { again?: string; no?: string } {
    const facts = this.measured(op, seen);
    if (op.mode === "drain") return { no: "a draining squad does not go in twice" };
    if ((op.regroups ?? 0) >= Tuning.SIEGE_REGROUPS) return { no: `it went in again ${op.regroups} time(s) already` };
    const need = this.travelTicks(home, room) + Tuning.SIEGE_REGROUP_MIN_LIFE;
    const young = fighters.filter((c) => (c.ticksToLive ?? 0) >= need);
    if (young.length < fighters.length * 0.7) return { no: `only ${young.length} of ${fighters.length} creeps have the ${need} ticks of life it takes` };
    const energy = Game.rooms[home]?.energyCapacityAvailable ?? 0;
    const spawns = Object.values(Game.spawns).filter((sp) => sp.pos.roomName === home).length;
    // What the sizing asks for may not be enough against what came out
    // to meet the squad: more ranged fighters are tried, one at a time.
    let d = SiegeProcess.decide(facts, energy, Tuning.SIEGE_REGROUP_MIN_LIFE, spawns, (op.tier ?? 0) as Tier);
    for (let n = 1; !d.go && n <= Tuning.SIEGE_REGROUP_EXTRA && facts.safeMode <= 0; n++) d = SiegeProcess.decide(facts, energy, Tuning.SIEGE_REGROUP_MIN_LIFE, spawns, (op.tier ?? 0) as Tier, n);
    if (!d.go || !d.squad || !op.squad) return { no: `judged again with what the fight showed, it cannot be done (${d.why})` };
    const role = (c: Creep): "w" | "h" | "r" => (c.body.some((p) => p.type === WORK) ? "w" : c.body.some((p) => p.type === RANGED_ATTACK) ? "r" : "h");
    const have = { w: 0, h: 0, r: 0 };
    for (const c of young) have[role(c)]++;
    const more = Math.max(0, d.squad.w - have.w) + Math.max(0, d.squad.h - have.h) + Math.max(0, d.squad.r - have.r);
    if (more > Tuning.SIEGE_REGROUP_EXTRA) return { no: `it would take ${more} more creeps, above the ${Tuning.SIEGE_REGROUP_EXTRA} a second entry may add` };
    const budget = op.budget ?? (op.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS;
    const short = more > 0 ? (op.spent >= budget ? "the budget is spent" : this.spare(home)) : undefined;
    if (short) return { no: `it needs ${more} more creep(s) and ${short}` };
    op.squad = { w: Math.max(op.squad.w, d.squad.w), h: Math.max(op.squad.h, d.squad.h), r: Math.max(op.squad.r, d.squad.r) };
    // Going in again to shoot the wall from a distance: the wreckers come
    // along behind the healers and are not replaced.
    if (d.shoot) op.shoot = true;
    op.regroups = (op.regroups ?? 0) + 1;
    op.regroup = true;
    return { again: more > 0 ? `It heals next door, is joined by ${more} more creep(s) and goes in again.` : "It heals next door and goes in again." };
  }

  override status(): string {
    const ops = Memory.siege?.ops ?? {};
    const rooms = Object.keys(ops);
    return rooms.length === 0 ? "no siege" : rooms.map((r) => `${r}: ${ops[r].state}`).join(", ");
  }

  explain(): string[] {
    const ops = Memory.siege?.ops ?? {};
    const lines = ["Carries out sieges of rooms you named with besiege(). Never starts one by itself, never against an ally or league member, and only from spare spawn time and spare energy."];
    for (const [room, op] of Object.entries(ops)) {
      lines.push(`${room}: ${op.state} since tick ${op.since}. ${op.why}.${op.home ? ` Home ${op.home}.` : ""} Spent ${op.spent} energy${op.cost ? ` of at most ${op.cost * Tuning.SIEGE_BUDGET_SQUADS}` : ""}.`);
      for (const entry of op.brain?.log ?? []) lines.push(`    ${entry}`);
    }
    if (Object.keys(ops).length === 0) lines.push("No siege is running.");
    return lines;
  }
}
