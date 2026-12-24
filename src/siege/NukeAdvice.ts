import { Tuning } from "../config/Tuning";
import { NUKE, NukeChoice, NukeHit } from "./NukeChoice";
import { SiegeFacts, SiegeScan } from "./SiegeScan";
import { SiegeProcess } from "./SiegeProcess";
import { SiegeTargets } from "./SiegeTargets";

// Whether a nuke is worth it for a siege, and the owner's command that
// launches one. See NukeChoice.ts for what a nuke does.
export class NukeAdvice {
  // Creeps alone against creeps after a nuke, in energy. The ghodium is
  // named beside it, not turned into energy: it has no fixed price.
  static weigh(facts: SiegeFacts, energyCapacity: number, workingTicks: number, spawns: number): { lines: string[]; hit?: NukeHit; worth: boolean } {
    const hit = NukeChoice.best(facts.map);
    if (!hit || hit.towers + hit.spawns + hit.others === 0) return { lines: ["Nuke: nothing vital would be destroyed; every tower, spawn and store stands under too strong a rampart."], worth: false };
    const alone = SiegeProcess.decide(facts, energyCapacity, workingTicks, spawns);
    const after = SiegeProcess.decide({ ...facts, map: hit.after }, energyCapacity, workingTicks, spawns);
    const what = [hit.towers ? `${hit.towers} tower${hit.towers === 1 ? "" : "s"}` : "", hit.spawns ? `${hit.spawns} spawn${hit.spawns === 1 ? "" : "s"}` : "", hit.others ? `${hit.others} store${hit.others === 1 ? "" : "s"}` : "", hit.walls ? `${hit.walls} wall tiles` : ""].filter(Boolean).join(", ");
    const lines = [`Nuke: best tile ${hit.x},${hit.y}, removing ${what}. Cost ${NUKE.energy} energy and ${NUKE.ghodium} ghodium; lands ${NUKE.flight} ticks after launch and kills every creep in the room, ours and allies' too.`];
    const left = hit.after.towers.length + hit.after.vital.filter((v) => v.type === "spawn").length;
    const creepsAlone = alone.go ? (alone.cost ?? 0) : Infinity;
    const withNuke = left === 0 ? NUKE.energy : after.go ? NUKE.energy + (after.cost ?? 0) : Infinity;
    let worth = false;
    if (withNuke === Infinity) lines.push(`  Not worth it: even afterwards a squad cannot finish (${after.why}).`);
    else if (creepsAlone === Infinity) {
      worth = true;
      lines.push(`  Creeps alone cannot do it (${alone.why}). With the nuke: ${left === 0 ? "no tower or spawn is left, no squad needed" : `a squad of ${after.cost} energy finishes`}, ${withNuke} energy in all. This only works with a nuke, so it is yours to decide.`);
    } else if (withNuke < creepsAlone) {
      worth = true;
      lines.push(`  Cheaper with the nuke: ${withNuke} energy in all against ${creepsAlone} for creeps alone.`);
    } else lines.push(`  Not worth it: creeps alone cost ${creepsAlone} energy against ${withNuke} with the nuke, and need no 50,000 ticks of warning.`);
    if (worth && facts.stored >= Tuning.SIEGE_NUKE_RAISE_ENERGY) lines.push(`  Caution: the room stores ${facts.stored} energy. Raising one rampart by 10 million costs 100,000, and the defender has the whole flight time to do it.`);
    return { lines, hit, worth };
  }

  // The owner's command. Without the word "launch" it only says what it
  // would do. A launch cannot be taken back.
  static command(roomName: string, word?: string): string {
    const no = SiegeTargets.refusal(roomName);
    if (no) return `Refused. ${no}`;
    if (!SiegeTargets.has(roomName)) return `Refused. ${roomName} is not on the siege list. Name it first: besiege("${roomName}").`;
    const zone = (name: string): boolean => {
      const status = Game.map.getRoomStatus?.(name)?.status;
      return status === "novice" || status === "respawn";
    };
    if (zone(roomName)) return `Refused. ${roomName} lies in a novice or respawn area: a nuke aimed there is removed without landing.`;
    const room = Game.rooms[roomName];
    if (!room) return `${roomName} cannot be seen right now. The tile is chosen from what stands there, so a creep or observer must be looking.`;
    const nuker = NukeChoice.nuker(roomName);
    if (!nuker) return `No nuker of ours within ${NUKE.reach} rooms of ${roomName} is loaded and ready (it needs level 8, ${NUKE.energy} energy and ${NUKE.ghodium} ghodium).`;
    if (zone(nuker.pos.roomName)) return `Refused. Our nuker in ${nuker.pos.roomName} stands in a novice or respawn area and cannot launch.`;
    const facts = SiegeScan.scan(room);
    const hit = NukeChoice.best(facts.map);
    if (!hit) return `Nothing vital in ${roomName} would be destroyed by a nuke.`;
    const text = `nuke from ${nuker.pos.roomName} at ${roomName} ${hit.x},${hit.y}: removes ${hit.towers} tower(s), ${hit.spawns} spawn(s), ${hit.others} store(s), ${hit.walls} wall tiles. It lands in ${NUKE.flight} ticks and kills every creep in the room, ours and allies' too`;
    if (word !== "launch") return `Would launch a ${text}.\nThis cannot be taken back, and a league member fighting there must agree first. To launch: nuke("${roomName}", "launch").`;
    const code = nuker.launchNuke(new RoomPosition(hit.x, hit.y, roomName));
    if (code !== OK) return `The launch failed with code ${code}. Nothing was spent.`;
    const at = Game.time + NUKE.flight;
    Memory.siege!.targets[roomName].nuke = { at, x: hit.x, y: hit.y };
    Game.notify(`Launched a ${text}. Landing at tick ${at}.`);
    return `Launched a ${text}. Landing at tick ${at}. The siege squad is timed to walk in right after it lands.`;
  }
}
