import { Tuning } from "../../config/Tuning";
import { Rules } from "../../conduct/Rules";
import { GatePlan, GateStay, GateVisitor } from "../../defense/GatePlan";
import { Gates } from "../../defense/Gates";
import { WallPlan } from "../../defense/WallPlan";
import { ColonyChild } from "./ColonyChild";

// Lets league members' creeps through the rampart line, and nobody else.
//
// The game has no "allies only" rampart: a rampart is private (only our
// creeps pass) or public (everyone's pass). So this process makes a few
// ramparts of the line public for exactly the ticks a league creep
// needs them, and only while the room holds no creep of any player
// outside the league. The rules are in defense/GatePlan.ts; the book of
// open gates, and the sweeps that shut whatever this process did not
// speak for this tick, are in defense/Gates.ts.
//
// It also shuts any rampart of ours it finds public that is not one of
// its gates, so a rampart opened by hand does not stay open.
export class GateProcess extends ColonyChild {
  static readonly TYPE = "gates";

  // What a creep cannot walk through, for finding the way across.
  private static readonly SOFT: string[] = ["road", "container", "rampart"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const colony = this.colony;
    const ramparts = view.structures.filter((s): s is StructureRampart => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my);
    const members = view.allied;

    // The gates that may open, worked out below; everything else of
    // ours that stands public is shut at the end.
    const wanted = new Map<number, string>();
    let why: string | undefined;
    const line = colony.wall?.t ?? [];
    if (line.length === 0) why = "no rampart line is planned yet";
    else if (members.length === 0 && Object.keys((this.state.linger as Record<string, number> | undefined) ?? {}).length === 0) why = "no league creep is in the room";
    else {
      const strangers = view.hostiles.length + this.strangePowerCreeps(room);
      const nextDoor = Object.values(Game.map.describeExits(room.name) ?? {}).some((next) => {
        const arm = next ? Memory.intel?.[next]?.arm : undefined;
        return arm !== undefined && Game.time - arm.at <= Tuning.SIEGE_MEMORY_TICKS;
      });
      why = GatePlan.shutReason({
        mode: Gates.mode(),
        bucket: Game.cpu.bucket,
        strangers,
        threat: colony.threat ?? 0,
        war: colony.war !== undefined,
        siege: colony.siege !== undefined && colony.siege > Game.time,
        nextDoor,
      });
    }

    if (why === undefined) {
      // A gate is a rampart of the line with nothing built under it.
      const built = new Set<number>();
      for (const s of view.structures) if (s.structureType !== STRUCTURE_RAMPART && s.structureType !== STRUCTURE_ROAD) built.add(s.pos.x * 50 + s.pos.y);
      const onLine = new Set(line);
      const gateable = ramparts.map((r) => r.pos.x * 50 + r.pos.y).filter((t) => onLine.has(t) && !built.has(t));
      const through = this.through(view.structures, line, gateable);

      const visitors: GateVisitor[] = [];
      const lapsed: string[] = [];
      for (const creep of members) {
        const owner = creep.owner.username;
        // RULE: a member who shot at us lately gets no gate until the
        // window in which stray shots are counted has passed.
        const record = Memory.players?.[owner];
        if (record?.slipAt !== undefined && Game.time - record.slipAt <= Tuning.ALLY_BREAK_TICKS) {
          if (!lapsed.includes(owner)) lapsed.push(owner);
          continue;
        }
        visitors.push({
          id: creep.id,
          owner,
          x: creep.pos.x,
          y: creep.pos.y,
          armed: Rules.isArmed(creep.body.map((p) => p.type)),
          asks: typeof creep.saying === "string" && creep.saying.toLowerCase().includes(Gates.WORD),
        });
      }
      const plan = GatePlan.wanted(gateable, through, visitors, (this.state.stays as Record<string, GateStay> | undefined) ?? {}, Game.time, Gates.mode());
      this.state.stays = plan.stays;
      this.state.refused = [...lapsed.map((owner) => `${owner}: a hostile act of theirs was noted in the last ${Tuning.ALLY_BREAK_TICKS} ticks`), ...plan.refused];
      // A gate stays a few ticks after its creep moved on, so the
      // creep's planned path does not shut in front of it.
      const linger: Record<string, number> = {};
      for (const [t, until] of Object.entries((this.state.linger as Record<string, number> | undefined) ?? {})) {
        if (until >= Game.time && gateable.includes(Number(t))) linger[t] = until;
      }
      for (const [t, owner] of plan.tiles) {
        linger[t] = Game.time + Tuning.GATE_LINGER_TICKS;
        wanted.set(t, owner);
      }
      for (const t of Object.keys(linger)) if (!wanted.has(Number(t))) wanted.set(Number(t), "a creep that just passed");
      this.state.linger = linger;
    } else {
      delete this.state.stays;
      delete this.state.linger;
      this.state.refused = [];
    }

    let open = 0;
    let stray = 0;
    for (const rampart of ramparts) {
      const t = rampart.pos.x * 50 + rampart.pos.y;
      if (wanted.has(t)) {
        Gates.open(rampart);
        open++;
      } else if (rampart.isPublic && !Gates.isOpen(rampart.id)) {
        rampart.setPublic(false);
        stray++;
      }
    }
    if (stray > 0) this.decide(`Shut ${stray} rampart${stray === 1 ? "" : "s"} found public that ${stray === 1 ? "is" : "are"} not a gate of mine`);
    const before = (this.state.open as number | undefined) ?? 0;
    if (open > 0 && before === 0) {
      const names = [...new Set(wanted.values())].filter((n) => n !== "a creep that just passed");
      this.decide(`Opened ${open} gate${open === 1 ? "" : "s"} at ${[...wanted.keys()].map((t) => `${Math.floor(t / 50)},${t % 50}`).join(" ")} for ${names.join(", ") || "a league creep"}`);
    } else if (open === 0 && before > 0) {
      this.decide(`Gates shut: ${why ?? "the league creep moved on, or stayed too long"}`);
    }
    this.state.open = open;
    this.state.why = why;
    this.state.members = members.length;
    // While a league creep is here this runs every tick. With none, a
    // look every few ticks is enough: nothing is open.
    if (members.length === 0 && open === 0) this.sleep(Tuning.GATE_WATCH_TICKS);
  }

  private strangePowerCreeps(room: Room): number {
    if (typeof FIND_HOSTILE_POWER_CREEPS === "undefined") return 0;
    return room.find(FIND_HOSTILE_POWER_CREEPS).filter((pc) => Memory.players?.[pc.owner.username]?.league !== true).length;
  }

  // The gates of the way across, where the line shuts a road through
  // the room. Worked out again when the line or the gates change.
  private through(structures: AnyStructure[], line: number[], gateable: number[]): number[] {
    const key = `${this.colony.wall?.at}:${line.length}:${gateable.length}:${structures.length}`;
    const kept = this.state.through as { key: string; t: number[]; shut: string[] } | undefined;
    if (kept && kept.key === key) return kept.t;
    const terrain = this.room!.getTerrain();
    const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL;
    const shut = WallPlan.shuts(walkable, line.map((t) => ({ x: Math.floor(t / 50), y: t % 50 })));
    let tiles: number[] = [];
    if (shut.length > 0) {
      const solid = new Set<number>();
      for (const s of structures) {
        if (!GateProcess.SOFT.includes(s.structureType) || (s.structureType === STRUCTURE_RAMPART && !(s as StructureRampart).my)) solid.add(s.pos.x * 50 + s.pos.y);
      }
      tiles = GatePlan.through((x, y) => walkable(x, y) && !solid.has(x * 50 + y), line, gateable, shut);
    }
    this.state.through = { key, t: tiles, shut };
    return tiles;
  }

  override status(): string {
    const open = (this.state.open as number | undefined) ?? 0;
    return open > 0 ? `${open} open for the league` : "shut";
  }

  explain(): string[] {
    const open = (this.state.open as number | undefined) ?? 0;
    const through = this.state.through as { t: number[]; shut: string[] } | undefined;
    const refused = (this.state.refused as string[] | undefined) ?? [];
    return [
      "Lets league members' creeps through the rampart line and nobody else. The game only knows ramparts open to everyone or to nobody, so a gate is opened for the ticks a league creep needs it, and only while no creep of any other player is in the room.",
      open > 0 ? `${open} gate${open === 1 ? " is" : "s are"} open right now.` : `All gates are shut: ${(this.state.why as string | undefined) ?? "no league creep is asking"}.`,
      ...(through && through.shut.length > 0
        ? [`Our line shuts the road through this room between ${through.shut.join(", ")}. ${through.t.length > 0 ? `The way across runs through the gates at ${through.t.map((t) => `${Math.floor(t / 50)},${t % 50}`).join(" ")}; they open for any league creep in the room, armed or not, for up to ${Tuning.GATE_THROUGH_TICKS} ticks of its visit.` : "No way across could be found through ramparts that can be gates."}`]
        : ["Our line shuts no road through this room, so only unarmed league creeps are let inside it."]),
      ...refused.map((r) => `No gate for ${r}.`),
      `A league creep within ${Tuning.GATE_NEAR} tiles of the line, or one that says "${Gates.WORD}" aloud, gets the nearest gates for up to ${Tuning.GATE_HOLD_TICKS} ticks. Gates are never ramparts over a building.`,
      `Everything shuts the tick a stranger appears, at threat, war or siege, with fighting creeps next door, and under ${Tuning.GATE_MIN_BUCKET} bucket. gates("off") switches the feature off.`,
    ];
  }
}
