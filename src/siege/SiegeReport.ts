import { Tuning } from "../config/Tuning";
import { Attrition } from "./Attrition";
import { Arsenal, Tier } from "./Arsenal";
import { Drain } from "./Drain";
import { Entry, EntryScore } from "./EntryScore";
import { Hold } from "./Hold";
import { NukeAdvice } from "./NukeAdvice";
import { SiegeScan } from "./SiegeScan";
import { SiegeTargets } from "./SiegeTargets";

// The console's answer to "what would it take to break this room?".
// Run on one of our own rooms it reads the other way round: what an
// attacker would need, and where our wall is weakest. It only reads and
// reports; nothing is made or sent.
export class SiegeReport {
  // Spawn energy of our strongest room: what our own bodies can cost.
  static ourEnergy(): number {
    let best = 0;
    for (const room of Object.values(Game.rooms)) if (room.controller?.my) best = Math.max(best, room.energyCapacityAvailable);
    return best;
  }

  // Life left when a wave arrives, from the nearest room we own.
  static workingTicks(target: string): number {
    let rooms = Infinity;
    for (const room of Object.values(Game.rooms)) if (room.controller?.my) rooms = Math.min(rooms, Game.map.getRoomLinearDistance(room.name, target));
    if (!Number.isFinite(rooms)) return Tuning.SIEGE_WORKING_TICKS;
    return Math.max(0, 1500 - rooms * Tuning.SIEGE_TICKS_PER_ROOM - 50);
  }

  private static todayEnergy(): number {
    return Math.max(0, ...Object.values(Game.rooms).filter((r) => r.controller?.my).map((r) => r.energyCapacityAvailable));
  }

  static forRoom(roomName: string, energy?: number, tier?: Tier): string {
    const room = Game.rooms[roomName];
    if (!room) return `${roomName} cannot be seen right now. A plan needs a creep or an observer looking at the room; this version sends no scout for it.`;
    const own = room.controller?.my === true;
    const facts = SiegeScan.scan(room);
    const working = own ? Tuning.SIEGE_WORKING_TICKS : SiegeReport.workingTicks(roomName);
    const { steps } = EntryScore.outside(facts.map);
    const c = room.controller;
    facts.controllerOpen = c !== undefined && [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => steps.has((c.pos.x + dx) * 50 + c.pos.y + dy)));

    const lines: string[] = [];
    lines.push(own ? `${roomName} (ours), seen as an attacker would see it:` : `${roomName}, owner ${facts.owner ?? "nobody"}, level ${facts.level}:`);
    if (!own) {
      const no = SiegeTargets.refusal(roomName);
      lines.push(no ? `  NOT ALLOWED: ${no}` : SiegeTargets.has(roomName) ? "  On the siege list." : `  Not on the siege list. Only you can add it: besiege("${roomName}", goal).`);
    }
    lines.push(
      `  Towers ${facts.map.towers.length} holding ${facts.towerEnergy} energy; ${facts.stored} more in storage and terminal; spawns ${facts.map.spawns}.`,
      `  Defenders seen: ${facts.defenders.length} that can fight${facts.defenders.length > 0 ? ` (${facts.map.melee ?? 0} a tick from the wall, ${facts.map.shots ?? 0} a tick at range)` : ""}; ${facts.builders} that can mend a wall${facts.builders > 0 ? `, by ${facts.map.repair ?? 0} hits a tick` : ""}.`,
      `  Walls and ramparts ${facts.map.barriers.length}, from ${SiegeReport.big(facts.weakest)} to ${SiegeReport.big(facts.strongest)} hits.`,
      `  Safe mode: ${facts.safeMode > 0 ? `running, ${facts.safeMode} ticks left` : "not running"}; ${facts.safeModes} in hand; ${facts.safeModeCooldown > 0 ? `none can start for ${facts.safeModeCooldown} ticks` : "no waiting time"}.`,
      `  Controller ${facts.controllerOpen ? "can be walked up to: a siege sends a CLAIM creep to block safe mode there, and a power creep could switch power on" : "is walled in"}. Power is ${facts.powerOn ? "on" : "off"}${facts.powerCreeps > 0 ? `, ${facts.powerCreeps} power creep(s) here` : ""}.`,
    );
    if (c?.owner && c.level > 0) lines.push(`  For the goal "claim": once no tower or spawn is left and nobody upgrades, the controller is free in about ${Math.round(Hold.ticksToFree(c.level, c.ticksToDowngrade ?? 0))} ticks. The room is watched meanwhile.`);

    const cases: Array<[string, number, Tier]> =
      energy !== undefined
        ? [[`${energy} energy, ${SiegeReport.tierName(tier ?? 0)}`, energy, tier ?? 0]]
        : [
            ...(own ? [] : ([[`our bodies today (${SiegeReport.ourEnergy()} energy), no boosts`, SiegeReport.ourEnergy(), 0]] as Array<[string, number, Tier]>)),
            ["a level 7 room, no boosts", 5600, 0],
            ["a level 8 room, no boosts", 12900, 0],
            ["a level 8 room, top boosts", 12900, 3],
          ];
    for (const [name, e, t] of cases) {
      const arsenal = Arsenal.of(e, t);
      const { best, alternative } = EntryScore.choose(EntryScore.entries(facts.map, arsenal, working));
      lines.push(`  With ${name}:`);
      if (!best) {
        lines.push("    No wall or vital building can be reached from the room's edge.");
        continue;
      }
      lines.push(`    Best way in: ${SiegeReport.entry(best, arsenal)}`);
      if (alternative) lines.push(`    Second way in: ${SiegeReport.entry(alternative, arsenal)}`);
      if (!best.sizing.ok && facts.map.towers.length > 0) lines.push(`    Draining the towers first: ${Drain.plan(facts, arsenal, working).why}.`);
    }
    // Wearing the towers down from the border, with the best body a
    // level 6 room (2,300 energy) or the given energy can make.
    if (!own && facts.map.towers.length > 0) lines.push(`  War of attrition, from the border: ${Attrition.plan(facts, energy ?? Math.max(2300, SiegeReport.todayEnergy()), 1500 - working).why}.`);
    if (facts.fortified?.length) lines.push(`  A power creep is holding ${facts.fortified.length} wall tile(s) untouchable right now (${facts.fortified.slice(0, 3).map((f) => `${f.x},${f.y}`).join(" ")}). The squad answers by changing to the other way in.`);
    // Nukes are a level 8 matter; shown where they could decide something.
    if (facts.level >= 7 || own) {
      const weighed = NukeAdvice.weigh(facts, energy ?? 12900, working, 3);
      if (own) lines.push(`  ${weighed.lines[0].replace("Nuke:", "A nuke on us:").replace(/ Cost .*$/, "")} A rampart of more than 5 million over each of these (10 million on the one tile aimed at) keeps it standing.`);
      else lines.push(...weighed.lines.map((l) => `  ${l}`));
    }
    if (own) lines.push("  The weakest way in above is the first place to strengthen: raise that wall, or bring tower fire to bear on the tiles in front of it.");
    return lines.join("\n");
  }

  private static entry(e: Entry, arsenal: Arsenal): string {
    const s = e.sizing;
    const where = `${e.open ? "unwalled building" : "wall"} at ${e.x},${e.y} (${SiegeReport.big(e.hits)} hits, ${e.pathLength} steps from the edge, ${Math.round(e.damage)} tower damage in front${e.pair ? ", two tile gap possible" : ""})`;
    if (!s.ok) return `${where}. NOT POSSIBLE: ${s.reasons.join("; ")}.`;
    const boosts = arsenal.tier > 0 ? `, compounds ${s.compounds.tough + s.compounds.work + s.compounds.heal + s.compounds.ranged + s.compounds.move} and ${s.labEnergy} lab energy` : "";
    return `${where}. Squad: ${s.wreckers} wreckers, ${s.healers} healers, ${s.ranged} ranged, plus one spare healer and wrecker. Takes ${Math.round(s.taken)} a tick against ${Math.round(s.healing)} healing. Wall falls in ${s.ticks} ticks, ${s.waves} wave(s). One wave costs ${s.energy} energy${boosts}.`;
  }

  private static tierName(tier: Tier): string {
    return tier === 0 ? "no boosts" : `boost tier ${tier}`;
  }

  private static big(n: number): string {
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)} million`;
    if (n >= 1e3) return `${Math.round(n / 1e3)} thousand`;
    return String(n);
  }
}
