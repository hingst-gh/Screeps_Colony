import { Tuning } from "../../config/Tuning";
import { NukePlan } from "../../defense/NukePlan";
import { NukeShelter } from "../../defense/NukeShelter";
import { Logger } from "../../kernel/Logger";
import { ColonyChild } from "./ColonyChild";

// Watches for nukes on their way to this room and has the buildings
// that matter most covered before they land: a rampart over each, high
// enough to take the blast (defense/NukePlan.ts). Builders raise them
// ahead of all other work (creeps/WorkerDuties.ts, "fortify"). The
// owner is told once for each nuke.
//
// It does nothing, and costs one look every NUKE_CHECK_TICKS, while no
// nuke is in the air. A nuke flies 50,000 ticks, so there is time.
// The creeps walk out before the landing (defense/NukeShelter.ts).
export class NukeProcess extends ColonyChild {
  static readonly TYPE = "nukes";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const nukes = typeof FIND_NUKES === "undefined" ? [] : room.find(FIND_NUKES);
    if (nukes.length === 0) {
      if (this.colony.nuke) {
        delete this.colony.nuke;
        this.decide("No nuke is on its way any more");
      }
      this.state.lines = [];
      this.sleep(Tuning.NUKE_CHECK_TICKS);
      return;
    }
    // Tell the owner once for each.
    const told = (this.state.told as string[] | undefined) ?? [];
    for (const nuke of nukes) {
      if (told.includes(nuke.id)) continue;
      told.push(nuke.id);
      const text = `A nuke launched from ${nuke.launchRoomName} lands in ${room.name} at ${nuke.pos.x},${nuke.pos.y} in ${nuke.timeToLand} ticks`;
      this.decide(text);
      Logger.notify(`${text}. The bot raises ramparts over the spawn, storage, terminal and towers in its reach. Every creep in the room dies when it lands.`);
    }
    this.state.told = told.filter((id) => nukes.some((n) => n.id === id));

    const level = room.controller?.level ?? 0;
    const most = (typeof RAMPART_HITS_MAX === "undefined" ? {} : (RAMPART_HITS_MAX as Record<number, number>))[level] ?? 0;
    const ramparts = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my);
    const { needs, lost } = NukePlan.needs(
      nukes.map((n) => ({ x: n.pos.x, y: n.pos.y })),
      view.structures.filter((s) => (s as OwnedStructure).my === true).map((s) => ({ x: s.pos.x, y: s.pos.y, type: s.structureType })),
      ramparts.map((r) => ({ x: r.pos.x, y: r.pos.y, hits: r.hits })),
      Tuning.NUKE_RAMPART_MARGIN,
      most,
    );
    const land = Game.time + Math.min(...nukes.map((n) => n.timeToLand));
    const need: { [tile: number]: number } = {};
    for (const n of needs) need[n.x * 50 + n.y] = n.need;
    this.colony.nuke = { land, need, left: NukePlan.left(needs) };

    // A rampart site where one is missing, one at a time.
    const sites = view.sites.filter((s) => s.structureType === STRUCTURE_RAMPART);
    const bare = needs.find((n) => n.have === 0 && !ramparts.some((r) => r.pos.x === n.x && r.pos.y === n.y) && !sites.some((s) => s.pos.x === n.x && s.pos.y === n.y));
    if (bare && sites.length === 0) room.createConstructionSite(bare.x, bare.y, STRUCTURE_RAMPART);

    const lines = needs.map((n) => `  ${n.type} at ${n.x},${n.y}: rampart ${n.have.toLocaleString("en-US")} of ${n.need.toLocaleString("en-US")} hits${n.have >= n.need ? ", ready" : ""}`);
    for (const l of lost) lines.push(`  ${l.type} at ${l.x},${l.y}: cannot be saved, a rampart at controller level ${level} holds at most ${most.toLocaleString("en-US")} hits`);
    // Buildings in the blast that get no rampart: rebuilding one costs
    // less than the 50,000 energy a rampart of 5 million does.
    const bare2 = view.structures.filter((s) => (s as OwnedStructure).my === true && !NukePlan.KEEP.includes(s.structureType) && s.structureType !== STRUCTURE_RAMPART && NukePlan.damageAt(s.pos.x, s.pos.y, nukes.map((n) => ({ x: n.pos.x, y: n.pos.y }))) > 0);
    if (bare2.length > 0) {
      const count: { [type: string]: number } = {};
      for (const s of bare2) count[s.structureType] = (count[s.structureType] ?? 0) + 1;
      lines.push(`  Left to the blast and rebuilt afterwards, which costs less than a rampart of millions: ${Object.entries(count).map(([type, n]) => `${n} ${type}`).join(", ")}.`);
    }
    const shelter = NukeShelter.room(room.name);
    lines.push(
      shelter
        ? `  Every creep in the room dies at the landing: ours walk to ${shelter} in the last ${Tuning.NUKE_LEAVE_TICKS} ticks and come back ${Tuning.NUKE_RETURN_TICKS} ticks after it. The spawn starts nothing new from ${Tuning.NUKE_LEAVE_TICKS + Tuning.NUKE_SPAWN_HOLD} ticks before.`
        : "  Every creep in the room dies at the landing, and this room has no room next door for ours to wait in.",
    );
    this.state.lines = [`${nukes.length} ${nukes.length === 1 ? "nuke lands" : "nukes land"} here, the first in ${land - Game.time} ticks. About ${Math.ceil(NukePlan.left(needs) / 100).toLocaleString("en-US")} energy of mending is still to do.`, ...lines];
  }

  override status(): string {
    const nuke = this.colony.nuke;
    return nuke ? `nuke in ${nuke.land - Game.time} ticks, ${Math.ceil(nuke.left / 100)} energy of ramparts to go` : "no nuke on its way";
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Watches for nukes on their way here and has ramparts raised over the spawn, storage, terminal, towers and other key buildings in their reach before they land.",
      ...(lines.length > 0 ? lines : ["No nuke is on its way."]),
    ];
  }
}
