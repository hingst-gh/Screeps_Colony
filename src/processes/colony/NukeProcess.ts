import { Tuning } from "../../config/Tuning";
import { NukePlan } from "../../defense/NukePlan";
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
//
// Not done yet: walking the creeps out of the room before the landing.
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
