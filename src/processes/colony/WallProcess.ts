import { SiegePlan } from "../../defense/SiegePlan";
import { LabPlan } from "../../labs/LabPlan";
import { Tuning } from "../../config/Tuning";
import { WallPlan } from "../../defense/WallPlan";
import { SourceLine, SourceSite } from "../../defense/SourceLine";
import { Conduct } from "../../conduct/Conduct";
import { Point } from "../../hauling/Matcher";
import { Placement } from "../../layout/Placement";
import { ColonyChild } from "./ColonyChild";

// Plans and places the rampart line around the base: the shortest line
// that shuts the base off from every exit, using the room's natural
// walls. Your own creeps walk through ramparts; nobody else's can.
//
// The line is drawn around everything the base holds now and the ground
// its extensions will grow onto, with a margin so that an enemy outside
// the line cannot reach a structure with ranged attacks. Builders raise
// the ramparts; this process only decides where they go.
export class WallProcess extends ColonyChild {
  static readonly TYPE = "walls";

  // Structures that make up the base. Roads, containers and things that
  // must stand elsewhere (a link by the controller, an extractor) do not
  // pull the line out to them.
  private static readonly BASE: string[] = ["spawn", "extension", "tower", "storage", "terminal", "lab", "factory", "powerSpawn", "nuker", "observer"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const level = room.controller!.level;
    const anchor = view.spawns[0];
    // From the level of the first tower, once it stands: a line nothing
    // covers with fire only delays, and before the tower every bit of
    // energy is better spent on getting it.
    if (!anchor || level < Tuning.WALL_FROM_LEVEL || (view.towers.length === 0 && !view.storage)) {
      this.state.note = `The rampart line is planned once the controller is level ${Tuning.WALL_FROM_LEVEL} and the first tower stands.`;
      this.sleep(50);
      return;
    }
    if (level < 4 && !this.colony.wall && (room.controller!.safeMode ?? 0) > Tuning.WALL_SAFE_MODE_LEAD) {
      this.state.note = `The rampart line waits until safe mode has ${Tuning.WALL_SAFE_MODE_LEAD} ticks left: until then the energy raises the controller.`;
      this.sleep(50);
      return;
    }

    let wall = this.colony.wall;
    let planned = false;
    const stale = !wall || wall.level !== level || Game.time - wall.at > Tuning.WALL_REPLAN_TICKS;
    if (stale && Game.cpu.bucket >= Tuning.WALL_PLAN_MIN_BUCKET) {
      const terrain = room.getTerrain();
      const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL;
      const base: Point[] = view.structures.filter((s) => WallProcess.BASE.includes(s.structureType)).map((s) => ({ x: s.pos.x, y: s.pos.y }));
      // Where the storage will stand, before it does, so the line does
      // not have to move when it is built.
      const hub = this.colony.hub;
      if (hub) base.push({ x: hub.x, y: hub.y }, { x: hub.sx, y: hub.sy });
      const labs = this.colony.labs;
      if (labs && labs.x >= 0) base.push(...LabPlan.tiles(labs));
      const core = this.colony.core;
      if (core) {
        base.push({ x: core.lx, y: core.ly });
        if (core.tx !== undefined && core.ty !== undefined) base.push({ x: core.tx, y: core.ty });
      }
      // The ground the checkerboard of extensions and towers will grow onto.
      const taken = new Set(view.structures.filter((s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_RAMPART).map((s) => `${s.pos.x},${s.pos.y}`));
      const keepClear = [...view.sources.map((s) => s.pos), room.controller!.pos];
      const free = (x: number, y: number): boolean =>
        walkable(x, y) && !taken.has(`${x},${y}`) && !keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 2);
      const built = view.structures.filter((s) => s.structureType === STRUCTURE_EXTENSION || s.structureType === STRUCTURE_TOWER).length;
      base.push(...Placement.extensionSpots(anchor.pos, free, Math.max(0, Tuning.WALL_BASE_STRUCTURES - built)));

      const most = level < 4 ? Tuning.WALL_EARLY_MAX_TILES : Tuning.WALL_MAX_TILES;
      let line = WallPlan.cut(walkable, WallPlan.grow(base, Tuning.WALL_MARGIN), most);
      // Nobody else can cross our ramparts. With a league that travels
      // through our rooms, a line that shuts the way between two sides
      // of the room is drawn tighter, if that opens it again.
      let margin: number = Tuning.WALL_MARGIN;
      let shut = line ? WallPlan.shuts(walkable, line) : [];
      if (line && shut.length > 0 && Conduct.leaguers().length > 0) {
        for (let less = Tuning.WALL_MARGIN - 1; less >= Tuning.WALL_MARGIN_LEAST && shut.length > 0; less--) {
          const tighter = WallPlan.cut(walkable, WallPlan.grow(base, less), most);
          if (!tighter) continue;
          const still = WallPlan.shuts(walkable, tighter);
          if (still.length < shut.length) {
            line = tighter;
            shut = still;
            margin = less;
          }
        }
      }
      if (shut.length > 0) this.state.shut = shut;
      else delete this.state.shut;
      this.state.margin = margin;
      if (line) {
        const changed = !wall || wall.t.length !== line.length || line.some((p) => !wall!.t.includes(p.x * 50 + p.y));
        // What was added for the sources is kept until it is planned
        // again against the new line, at the next look.
        wall = { t: line.map((p) => p.x * 50 + p.y), at: Game.time, level, o: wall?.o };
        this.colony.wall = wall;
        planned = true;
        delete this.state.failed;
        if (changed) this.decide(`Planned a rampart line of ${line.length} tiles around the base (${base.length} tiles of base, ${margin} tiles of margin)` + (shut.length > 0 ? `; it shuts the way between ${shut.join(", ")} for other players` : ""));
      } else {
        // Keep an old line if there is one; try again later.
        if (wall) wall.at = Game.time;
        else this.colony.wall = wall = { t: [], at: Game.time, level };
        this.state.failed = `No line could be planned: the base reaches the room's exits, or the line would need more than ${most} ramparts${level < 4 ? " (the most worth keeping up before level 4)" : ""}.`;
      }
    }
    if (!wall) return;
    if (!planned) this.planSources(wall);

    // Sites, a few at a time, so builders are not spread thin and each
    // new rampart is raised past its first fragile hits at once.
    const sites = view.sites.filter((s) => s.structureType === STRUCTURE_RAMPART);
    const has = new Set<number>();
    for (const s of view.structures) if (s.structureType === STRUCTURE_RAMPART) has.add(s.pos.x * 50 + s.pos.y);
    for (const s of sites) has.add(s.pos.x * 50 + s.pos.y);
    const missing = wall.t.filter((t) => !has.has(t));
    let open = Tuning.WALL_SITES_MAX - sites.length;
    let placed = 0;
    // No new sites while ramparts already standing are close to decaying away.
    // (Under siege every hole gets its site at once.)
    const siege = this.colony.siege !== undefined && this.colony.siege > Game.time;
    const fragile = !siege && view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && s.hits < Tuning.RAMPART_URGENT_HITS);
    for (const t of missing) {
      // Not with an enemy in the room; in a lull with a force next door,
      // fallen ramparts are put back at once.
      if (open <= 0 || fragile || (this.colony.threat >= 2 && view.hostiles.length > 0)) break;
      if (room.createConstructionSite(Math.floor(t / 50), t % 50, STRUCTURE_RAMPART) === OK) {
        open--;
        placed++;
      }
    }
    if (placed > 0) this.decide(`Placed ${placed} rampart sites on the line; ${missing.length - placed} more to come`);

    // The ramparts that bring sources inside come after the base's own
    // line: only when that stands whole and half raised, storage has
    // energy to spare and nothing threatens the room. A room short of
    // energy is not handed a second wall to raise.
    const added = wall.o ?? [];
    const addedMissing = added.filter((t) => !has.has(t));
    delete this.state.addedWaits;
    if (addedMissing.length > 0) {
      const lineHits = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && wall!.t.includes(s.pos.x * 50 + s.pos.y)).map((s) => s.hits);
      const enough = Tuning.SOURCE_LINE_AFTER_SHARE * (Tuning.RAMPART_HITS[level] ?? 0);
      const waits =
        lineHits.length < wall.t.length
          ? "the base's own line does not stand whole yet"
          : Math.min(...lineHits) < enough
            ? `the weakest rampart of the base's line is still under ${enough} hits`
            : (view.storage?.store.getUsedCapacity(RESOURCE_ENERGY) ?? 0) < Tuning.SOURCE_LINE_MIN_STOCK
              ? `storage holds less than ${Tuning.SOURCE_LINE_MIN_STOCK} energy`
              : this.colony.war !== undefined || siege || view.hostiles.length > 0
                ? "a war or an enemy force is on"
                : fragile
                  ? "a rampart is close to decaying away"
                  : undefined;
      if (waits) this.state.addedWaits = waits;
      else {
        let more = 0;
        for (const t of addedMissing) {
          if (open <= 0) break;
          if (room.createConstructionSite(Math.floor(t / 50), t % 50, STRUCTURE_RAMPART) === OK) {
            open--;
            more++;
          }
        }
        if (more > 0) this.decide(`Placed ${more} rampart sites that bring sources inside; ${addedMissing.length - more} more to come`);
      }
    }
    this.state.added = added.length;
    this.state.addedBuilt = added.length - addedMissing.length;

    const standing = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && wall!.t.includes(s.pos.x * 50 + s.pos.y));
    this.state.note = undefined;
    this.state.length = wall.t.length;
    this.state.built = standing.length;
    this.state.weakest = standing.reduce((least, s) => Math.min(least, s.hits), Infinity);
    const braced = this.colony.war === undefined && this.colony.brace === true;
    this.state.goal = SiegePlan.rampartGoal(level, this.colony.war !== undefined || braced, braced || this.colony.raise === true);
    this.state.braced = braced;
    this.sleep(Tuning.WALL_CHECK_TICKS);
  }

  // Which sources are brought inside the ramparts, and with which extra
  // tiles (defense/SourceLine.ts). Planned again when the base's line
  // changed, when a miner's tile changed, and at the usual interval.
  private planSources(wall: NonNullable<ColonyMemory["wall"]>): void {
    const view = this.view!;
    const room = view.room;
    const level = room.controller!.level;
    const storage = view.storage;
    if (level < Tuning.SOURCE_LINE_FROM_LEVEL || !storage || wall.t.length === 0) {
      this.state.sources = [`Sources are brought inside the ramparts from level ${Tuning.SOURCE_LINE_FROM_LEVEL}, once storage and the base's line stand.`];
      return;
    }
    // Where each miner stands: on the container beside its source.
    const boxes = view.sources.map((source) => ({ source, box: view.containers.find((c) => c.pos.getRangeTo(source.pos) <= 1) }));
    const sign = boxes.map((b) => (b.box ? `${b.source.id}:${b.box.pos.x * 50 + b.box.pos.y}` : "")).join(",");
    const due = wall.oa === undefined || wall.oa < wall.at || wall.og !== sign || Game.time - wall.oa > Tuning.WALL_REPLAN_TICKS;
    if (!due || Game.cpu.bucket < Tuning.WALL_PLAN_MIN_BUCKET) return;
    const sites: SourceSite[] = [];
    const named = new Map<string, string>();
    const none: string[] = [];
    for (const { source, box } of boxes) {
      const name = `The source at ${source.pos.x},${source.pos.y}`;
      if (!box) {
        none.push(`${name}: not planned yet, its container does not stand.`);
        continue;
      }
      named.set(source.id, name);
      // The way home as the road to the source was laid (BuildProcess).
      const hub = this.colony.hub;
      const centre = hub ? new RoomPosition(hub.x, hub.y, room.name) : storage.pos;
      const way = [{ x: centre.x, y: centre.y }, ...centre.findPathTo(box.pos, { ignoreCreeps: true, range: 0, plainCost: 2, swampCost: 3 }).map((step) => ({ x: step.x, y: step.y }))];
      sites.push({ id: source.id, spot: { x: box.pos.x, y: box.pos.y }, way });
    }
    const terrain = room.getTerrain();
    const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL;
    const line = wall.t.map((t) => ({ x: Math.floor(t / 50), y: t % 50 }));
    const choice = SourceLine.choose(
      walkable,
      line,
      sites,
      { each: Tuning.SOURCE_LINE_EXTRA_EACH, all: Tuning.SOURCE_LINE_EXTRA_ALL, range: Tuning.SOURCE_LINE_RANGE },
      // With a league that travels through our rooms, no way through
      // the room is shut that the base's line leaves open.
      Conduct.leaguers().length === 0,
    );
    const tiles = choice.tiles.map((p) => p.x * 50 + p.y);
    const changed = !wall.o || wall.o.length !== tiles.length || tiles.some((t) => !wall.o!.includes(t));
    wall.o = tiles;
    wall.oa = Game.time;
    wall.og = sign;
    const lines = [
      ...choice.verdicts.map((v) => `${named.get(v.id)}: ${v.taken ? "inside" : "left outside"}, ${v.why}${v.taken && v.other !== undefined && v.how !== "is" ? ` (the other way, ${v.how === "cover" ? "more line round it" : "ramparts over its way"}, would take ${v.other})` : ""}.`),
      ...none,
    ];
    this.state.sources = lines;
    if (changed) this.decide(`Planned ${tiles.length} ramparts beyond the base's line to keep ${choice.taken.length} of ${view.sources.length} sources harvesting under siege. ${lines.join(" ")}`);
  }

  override status(): string {
    if (this.state.note) return "not yet";
    return `${this.state.built ?? 0} of ${this.state.length ?? 0} ramparts on the line`;
  }

  explain(): string[] {
    const head = "Plans the rampart line around the base: the shortest line that shuts it off from every exit, using natural walls. Your own creeps pass through; others cannot.";
    if (this.state.note) return [head, this.state.note as string];
    const weakest = this.state.weakest as number | null;
    return [
      head,
      ...(this.state.failed ? [this.state.failed as string] : []),
      ...((this.state.shut as string[] | undefined)?.length ? [`The line shuts the way through the room between ${(this.state.shut as string[]).join(", ")}: other players, the league included, cannot cross our ramparts and must go round by another room.`] : []),
      `The line is ${this.state.length ?? 0} tiles; ${this.state.built ?? 0} ramparts stand on it.` +
        (weakest !== null && weakest !== undefined && Number.isFinite(weakest) ? ` The weakest has ${weakest} hits; the goal at this level is ${this.state.goal}.` : "") +
        (this.state.braced ? " That is the higher goal: the room is open to every player, or will be within three weeks, and storage has energy to spare." : ""),
      `It is drawn ${(this.state.margin as number | undefined) ?? Tuning.WALL_MARGIN} tiles out from the base and the ground its extensions will use, and planned again when the controller level changes.`,
      `At most ${Tuning.WALL_SITES_MAX} rampart sites at a time. Builders raise the weakest rampart first.`,
      ...(((this.state.sources as string[] | undefined) ?? []).length > 0
        ? [
            `Sources inside the ramparts, so the room goes on harvesting when besieged: ${(this.state.added as number | undefined) ?? 0} ramparts are added to the base's line for them, ${(this.state.addedBuilt as number | undefined) ?? 0} stand or are being built. One source may add ${Tuning.SOURCE_LINE_EXTRA_EACH} at most, all together ${Tuning.SOURCE_LINE_EXTRA_ALL}.`,
            ...(this.state.sources as string[]),
            ...(this.state.addedWaits ? [`The added ramparts wait: ${this.state.addedWaits as string}.`] : []),
          ]
        : []),
    ];
  }
}
