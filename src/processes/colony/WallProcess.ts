import { SiegePlan } from "../../defense/SiegePlan";
import { LabPlan } from "../../labs/LabPlan";
import { Tuning } from "../../config/Tuning";
import { WallPlan } from "../../defense/WallPlan";
import { NotchPlan } from "../../defense/NotchPlan";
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
  // The way the line is planned. A line planned another way is planned again.
  private static readonly PLAN = 2;
  private static plannedAt = -1;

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
    // From level 4 with storage the line takes the sources in where
    // that is cheap enough (defense/SourceLine.ts). Each miner stands on
    // the container beside its source; when one of those appears or
    // moves, the line is planned again.
    const withSources = !Tuning.SOURCE_LINE_HOLD && level >= Tuning.SOURCE_LINE_FROM_LEVEL && view.storage !== undefined;
    const boxes = withSources ? view.sources.map((source) => ({ source, box: view.containers.find((c) => c.pos.getRangeTo(source.pos) <= 1) })) : [];
    const sign = boxes.map((b) => (b.box ? `${b.source.id}:${b.box.pos.x * 50 + b.box.pos.y}` : "")).join(",");
    const stale = !wall || wall.level !== level || Game.time - wall.at > Tuning.WALL_REPLAN_TICKS || wall.v !== WallProcess.PLAN || (wall.og ?? "") !== sign;
    const rampartAt = new Set<number>();
    for (const s of view.structures) if (s.structureType === STRUCTURE_RAMPART) rampartAt.add(s.pos.x * 50 + s.pos.y);
    // One room a tick: a plan is a burst of CPU, and after a deploy
    // every room wants one at once.
    if (stale && Game.cpu.bucket >= Tuning.WALL_PLAN_MIN_BUCKET && WallProcess.plannedAt !== Game.time) {
      WallProcess.plannedAt = Game.time;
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
      // The line as it stands is kept wherever that costs nothing.
      // (On hold, a new line planned earlier does not count: the one
      // that stands does.)
      const standing = ((Tuning.SOURCE_LINE_HOLD ? undefined : wall?.n) ?? wall?.t ?? []).map((t) => ({ x: Math.floor(t / 50), y: t % 50 }));
      let line = WallPlan.cut(walkable, WallPlan.grow(base, Tuning.WALL_MARGIN), most, standing);
      // Nobody else can cross our ramparts. With a league that travels
      // through our rooms, a line that shuts the way between two sides
      // of the room is drawn tighter, if that opens it again.
      let margin: number = Tuning.WALL_MARGIN;
      let shut = line ? WallPlan.shuts(walkable, line) : [];
      if (line && shut.length > 0 && Conduct.leaguers().length > 0) {
        for (let less = Tuning.WALL_MARGIN - 1; less >= Tuning.WALL_MARGIN_LEAST && shut.length > 0; less--) {
          const tighter = WallPlan.cut(walkable, WallPlan.grow(base, less), most, standing);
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
        const baseLength = line.length;
        let cover: Point[] = [];
        let verdicts: string[] = [
          Tuning.SOURCE_LINE_HOLD
            ? "Taking the sources inside the line is on hold until the designs have been tested in the simulator. The line stays as it is."
            : `Sources are taken inside the line from level ${Tuning.SOURCE_LINE_FROM_LEVEL}, once storage stands.`,
        ];
        let taken = 0;
        if (withSources) {
          const sites: SourceSite[] = [];
          const named = new Map<string, string>();
          const none: string[] = [];
          const centre = hub ? new RoomPosition(hub.x, hub.y, room.name) : view.storage!.pos;
          for (const { source, box } of boxes) {
            const name = `The source at ${source.pos.x},${source.pos.y}`;
            if (!box) {
              none.push(`${name}: not planned yet, its container does not stand.`);
              continue;
            }
            named.set(source.id, name);
            // The way home as the road to the source was laid (BuildProcess).
            const way = [{ x: centre.x, y: centre.y }, ...centre.findPathTo(box.pos, { ignoreCreeps: true, range: 0, plainCost: 2, swampCost: 3 }).map((step) => ({ x: step.x, y: step.y }))];
            sites.push({ id: source.id, spot: { x: box.pos.x, y: box.pos.y }, way });
          }
          const choice = SourceLine.choose(
            walkable,
            WallPlan.grow(base, margin),
            line,
            sites,
            { each: Tuning.SOURCE_LINE_EXTRA_EACH, all: Tuning.SOURCE_LINE_EXTRA_ALL, range: Tuning.SOURCE_LINE_RANGE, shield: Tuning.SOURCE_LINE_SHIELD, most },
            standing,
            // With a league that travels through our rooms, no way
            // through the room is shut that the base's line leaves open.
            Conduct.leaguers().length === 0,
          );
          line = choice.line;
          cover = choice.cover;
          taken = choice.taken.length;
          verdicts = [...choice.verdicts.map((v) => `${named.get(v.id)}: ${v.taken ? "inside" : "left outside"}, ${v.why}.`), ...none];
          shut = WallPlan.shuts(walkable, line);
          if (shut.length > 0) this.state.shut = shut;
          else delete this.state.shut;
        }
        this.state.sources = verdicts;
        this.state.baseLength = baseLength;
        const tiles = line.map((p) => p.x * 50 + p.y);
        const old = wall;
        const aim = old?.n ?? old?.t;
        const changed = !aim || aim.length !== tiles.length || tiles.some((t) => !aim.includes(t));
        const same = old !== undefined && old.t.length === tiles.length && tiles.every((t) => old.t.includes(t));
        // A line that stands is not given up for a plan: it stays the
        // line until the new one stands as strong (see below).
        const stands = old !== undefined && old.t.some((t) => rampartAt.has(t));
        wall = { t: tiles, at: Game.time, level, v: WallProcess.PLAN, og: sign };
        if (old && !same && stands) {
          wall.t = old.t;
          wall.n = tiles;
        }
        if (cover.length > 0) wall.o = cover.map((p) => p.x * 50 + p.y);
        if (old?.r) wall.r = old.r;
        if (old?.b) wall.b = old.b;
        this.colony.wall = wall;
        delete this.state.failed;
        if (changed) {
          const fresh = tiles.filter((t) => !rampartAt.has(t)).length;
          const leaving = wall.n ? wall.t.filter((t) => !tiles.includes(t)).length : 0;
          this.decide(
            `Planned a rampart line of ${line.length} tiles around the base${withSources ? ` and ${taken} of ${view.sources.length} sources (${baseLength} for the base alone)` : ""} (${base.length} tiles of base, ${margin} tiles of margin)` +
              (cover.length > 0 ? `, and ${cover.length} ramparts over miners or road tiles within range of fire` : "") +
              (wall.n ? `; ${fresh} are new, and ${leaving} of today's are given up once the new ones stand as strong` : "") +
              (shut.length > 0 ? `; it shuts the way between ${shut.join(", ")} for other players` : "") +
              (withSources ? `. ${verdicts.join(" ")}` : ""),
          );
        }
      } else {
        // Keep an old line if there is one; try again later.
        if (wall) wall.at = Game.time;
        else this.colony.wall = wall = { t: [], at: Game.time, level };
        this.state.failed = `No line could be planned: the base reaches the room's exits, or the line would need more than ${most} ramparts${level < 4 ? " (the most worth keeping up before level 4)" : ""}.`;
      }
    }
    if (!wall) return;

    // Ramparts given up: no longer mended, they decay by themselves.
    // Forgotten once gone, or when a plan wants the tile again.
    if (wall.r) {
      wall.r = wall.r.filter((t) => rampartAt.has(t) && !wall!.t.includes(t) && !(wall!.n ?? []).includes(t) && !(wall!.o ?? []).includes(t) && !(wall!.b ?? []).includes(t));
      if (wall.r.length === 0) delete wall.r;
    }
    const retired = new Set(wall.r ?? []);

    // Sites, a few at a time, so builders are not spread thin and each
    // new rampart is raised past its first fragile hits at once.
    const sites = view.sites.filter((s) => s.structureType === STRUCTURE_RAMPART);
    const has = new Set<number>(rampartAt);
    for (const s of sites) has.add(s.pos.x * 50 + s.pos.y);
    const missing = wall.t.filter((t) => !has.has(t));
    let open = Tuning.WALL_SITES_MAX - sites.length;
    let placed = 0;
    // No new sites while ramparts already standing are close to decaying away.
    // (Under siege every hole gets its site at once.)
    const siege = this.colony.siege !== undefined && this.colony.siege > Game.time;
    const fragile = !siege && view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && s.hits < Tuning.RAMPART_URGENT_HITS && !retired.has(s.pos.x * 50 + s.pos.y));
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

    // Changing over to a new line, and the ramparts over miners and
    // road tiles: both come after the line that stands. They are
    // started only when that stands whole and half raised, storage has
    // energy to spare and nothing threatens the room, so a room short
    // of energy is not handed a second wall to raise.
    const hitsAt = new Map<number, number>();
    for (const s of view.structures) if (s.structureType === STRUCTURE_RAMPART) hitsAt.set(s.pos.x * 50 + s.pos.y, s.hits);
    const lineHits = wall.t.filter((t) => hitsAt.has(t)).map((t) => hitsAt.get(t)!);
    const weakestNow = lineHits.length > 0 ? Math.min(...lineHits) : 0;
    const enough = Tuning.SOURCE_LINE_AFTER_SHARE * (Tuning.RAMPART_HITS[level] ?? 0);
    const waits = Tuning.SOURCE_LINE_HOLD
      ? "on hold until the designs have been tested in the simulator"
      : lineHits.length < wall.t.length
        ? "the line that stands is not whole"
        : weakestNow < enough
          ? `the weakest rampart of the line that stands is still under ${enough} hits`
          : (view.storage?.store.getUsedCapacity(RESOURCE_ENERGY) ?? 0) < Tuning.SOURCE_LINE_MIN_STOCK
            ? `storage holds less than ${Tuning.SOURCE_LINE_MIN_STOCK} energy`
            : this.colony.war !== undefined || siege || view.hostiles.length > 0
              ? "a war or an enemy force is on"
              : fragile
                ? "a rampart is close to decaying away"
                : undefined;
    const more = (tiles: number[], what: string): void => {
      let count = 0;
      const lack = tiles.filter((t) => !has.has(t));
      for (const t of lack) {
        if (open <= 0) break;
        if (room.createConstructionSite(Math.floor(t / 50), t % 50, STRUCTURE_RAMPART) === OK) {
          open--;
          count++;
        }
      }
      if (count > 0) this.decide(`Placed ${count} rampart sites ${what}; ${lack.length - count} more to come`);
    };
    delete this.state.waits;
    delete this.state.next;
    if (wall.n) {
      const next = wall.n;
      const lack = next.filter((t) => !has.has(t));
      const up = next.filter((t) => hitsAt.has(t));
      this.state.next = { length: next.length, built: up.length, leaving: wall.t.filter((t) => !next.includes(t)).length };
      if (lack.length > 0) {
        if (waits) this.state.waits = waits;
        else more(next, "on the new line");
      } else if (up.length === next.length) {
        // The new line stands whole. It becomes the line once its
        // weakest rampart is as strong as the old line's weakest, or
        // as strong as builders raise a rampart in peace.
        const asStrong = 0.95 * Math.min(weakestNow, 0.8 * (Tuning.RAMPART_HITS[level] ?? 0));
        const weakestNew = Math.min(...next.map((t) => hitsAt.get(t)!));
        if (weakestNew >= asStrong) {
          const keep = new Set<number>([...next, ...(wall.o ?? []), ...(wall.b ?? [])]);
          // Not a rampart that shields a building or the controller's side.
          const shielding = new Set<number>();
          for (const s of view.structures) {
            if (s.structureType !== STRUCTURE_RAMPART && s.structureType !== STRUCTURE_ROAD) shielding.add(s.pos.x * 50 + s.pos.y);
          }
          const ctl = room.controller!.pos;
          const leaving = wall.t.filter((t) => !keep.has(t) && !shielding.has(t) && Math.max(Math.abs(Math.floor(t / 50) - ctl.x), Math.abs((t % 50) - ctl.y)) > 1);
          wall.r = [...new Set([...(wall.r ?? []), ...leaving])];
          if (wall.r.length === 0) delete wall.r;
          wall.t = next;
          delete wall.n;
          wall.at = Game.time;
          delete this.state.next;
          this.decide(`The new rampart line of ${next.length} tiles stands as strong as the old one and is the line from now on. ${leaving.length} ramparts of the old line are no longer mended and decay by themselves`);
        } else this.state.waits = `the new line's weakest rampart has ${weakestNew} hits and takes over at ${Math.ceil(asStrong)}`;
      }
    }
    const added = wall.o ?? [];
    if (!wall.n && added.some((t) => !has.has(t))) {
      if (waits) this.state.waits = waits;
      else more(added, "over miners and road tiles within range of fire");
    }
    // Nubs in front of the line (NotchPlan): worked out again whenever
    // the line was planned, and started only when the line stands at
    // its goal, so they never take energy the line still needs.
    delete this.state.nubs;
    if (Tuning.NOTCHES && level >= Tuning.NOTCH_FROM_LEVEL && !wall.n && wall.t.length > 0) {
      if (wall.ba !== wall.at && Game.cpu.bucket >= Tuning.WALL_PLAN_MIN_BUCKET && WallProcess.plannedAt !== Game.time) {
        WallProcess.plannedAt = Game.time;
        const terrain = room.getTerrain();
        const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL;
        const blocked = new Set<number>(added);
        for (const s of view.structures) if (s.structureType !== STRUCTURE_RAMPART && s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER) blocked.add(s.pos.x * 50 + s.pos.y);
        const planned = NotchPlan.nubs(walkable, wall.t.map((t) => ({ x: Math.floor(t / 50), y: t % 50 })), (x, y) => blocked.has(x * 50 + y), Tuning.NOTCH_MIN_STRETCH);
        const tiles = planned.nubs.map((p) => p.x * 50 + p.y);
        // Nubs of an earlier line that this one has no use for decay.
        const gone = (wall.b ?? []).filter((t) => !tiles.includes(t) && !wall!.t.includes(t) && !added.includes(t) && rampartAt.has(t));
        if (gone.length > 0) wall.r = [...new Set([...(wall.r ?? []), ...gone])];
        const fresh = wall.b === undefined || wall.b.length !== tiles.length || tiles.some((t) => !wall!.b!.includes(t));
        wall.b = tiles;
        wall.ba = wall.at;
        if (fresh && tiles.length > 0) this.decide(`Planned ${tiles.length} ramparts in front of the line, two of every three tiles, with ${planned.notches.length} tiles left open between them: a wrecker has to stand in one of those, where three ramparts of the line touch it`);
      }
      const nubs = wall.b ?? [];
      const enoughForNubs = Tuning.NOTCH_AFTER_SHARE * (Tuning.RAMPART_HITS[level] ?? 0);
      const nubWaits =
        lineHits.length < wall.t.length
          ? "the line is not whole"
          : weakestNow < enoughForNubs
            ? `the weakest rampart of the line is still under ${enoughForNubs} hits`
            : this.colony.war !== undefined || siege || view.hostiles.length > 0
              ? "a war or an enemy force is on"
              : fragile
                ? "a rampart is close to decaying away"
                : undefined;
      if (nubs.some((t) => !has.has(t)) && !nubWaits) more(nubs, "in front of the line");
      this.state.nubs = { length: nubs.length, built: nubs.filter((t) => rampartAt.has(t)).length, waits: nubs.some((t) => !has.has(t)) ? nubWaits : undefined };
    }
    this.state.added = added.length;
    this.state.addedBuilt = added.filter((t) => has.has(t)).length;
    this.state.retired = wall.r?.length ?? 0;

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

  private sourceLines(): string[] {
    const sources = (this.state.sources as string[] | undefined) ?? [];
    if (sources.length === 0) return [];
    const next = this.state.next as { length: number; built: number; leaving: number } | undefined;
    const added = (this.state.added as number | undefined) ?? 0;
    const retired = (this.state.retired as number | undefined) ?? 0;
    return [
      `Sources inside the line, so the room goes on harvesting when besieged. The line round the base alone would be ${this.state.baseLength ?? "?"} tiles; one source may add ${Tuning.SOURCE_LINE_EXTRA_EACH} ramparts in the end, all together ${Tuning.SOURCE_LINE_EXTRA_ALL}.`,
      ...sources,
      ...(next ? [`A new line of ${next.length} tiles is being raised: ${next.built} of its ramparts stand. The line above stays the line until the new one stands as strong; then ${next.leaving} of its ramparts are given up.`] : []),
      ...(added > 0 ? [`${added} ramparts besides the line go over miners and road tiles that stay within range of fire; ${(this.state.addedBuilt as number | undefined) ?? 0} stand or are being built.`] : []),
      ...(this.state.waits ? [`New ramparts wait: ${this.state.waits as string}.`] : []),
      ...(retired > 0 ? [`${retired} ramparts of an earlier line are no longer mended and decay by themselves.`] : []),
    ];
  }

  override status(): string {
    if (this.state.note) return "not yet";
    return `${this.state.built ?? 0} of ${this.state.length ?? 0} ramparts on the line`;
  }

  explain(): string[] {
    const head = "Plans the rampart line around the base: the shortest line that shuts it off from every exit, using natural walls. Your own creeps pass through; others cannot.";
    if (this.state.note) return [head, this.state.note as string];
    const weakest = this.state.weakest as number | null;
    const nubs = this.state.nubs as { length: number; built: number; waits?: string } | undefined;
    return [
      head,
      ...(this.state.failed ? [this.state.failed as string] : []),
      ...((this.state.shut as string[] | undefined)?.length ? [`The line shuts the way through the room between ${(this.state.shut as string[]).join(", ")}: other players, the league included, cannot cross our ramparts and must go round by another room.`] : []),
      `The line is ${this.state.length ?? 0} tiles; ${this.state.built ?? 0} ramparts stand on it.` +
        (weakest !== null && weakest !== undefined && Number.isFinite(weakest) ? ` The weakest has ${weakest} hits; the goal at this level is ${this.state.goal}.` : "") +
        (this.state.braced ? " That is the higher goal: the room is open to every player, or will be within three weeks, and storage has energy to spare." : ""),
      `It is drawn ${(this.state.margin as number | undefined) ?? Tuning.WALL_MARGIN} tiles out from the base and the ground its extensions will use, and planned again when the controller level changes.`,
      `At most ${Tuning.WALL_SITES_MAX} rampart sites at a time. Builders raise the weakest rampart first.`,
      ...(nubs && nubs.length > 0
        ? [`In front of the line ${nubs.length} more ramparts are planned, two of every three tiles, so that a wrecker has to stand in the gap between them; ${nubs.built} stand.` + (nubs.waits ? ` The rest wait: ${nubs.waits}.` : "")]
        : []),
      ...this.sourceLines(),
    ];
  }
}
