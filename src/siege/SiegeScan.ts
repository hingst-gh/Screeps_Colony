import { BattleSim, Unit } from "../combat/BattleSim";
import { Tuning } from "../config/Tuning";
import { SiegeMap } from "./EntryScore";
import { SiegeAdapter } from "./SiegeAdapter";

// What can be seen of a room that matters to a siege, as plain data.
export interface SiegeFacts {
  room: string;
  owner?: string;
  from?: number; // the border (exit direction) a squad of ours would come over, when that is known
  level: number;
  map: SiegeMap;
  towerEnergy: number;
  stored: number; // energy in storage and terminal
  sources?: number;
  fortified?: Array<{ x: number; y: number }>; // walls a power creep is holding untouchable right now
  safeMode: number; // ticks left of a running safe mode
  safeModes: number; // charges in hand
  safeModeCooldown: number;
  controllerOpen: boolean; // a creep can walk up to the controller
  powerOn: boolean;
  powerCreeps: number;
  defenders: Unit[]; // the owner's creeps that can fight, as the battle model sees them
  builders: number; // its creeps that can mend a wall
  strongest: number; // strongest and weakest wall
  weakest: number;
}

export class SiegeScan {
  static scan(room: Room): SiegeFacts {
    const terrain = room.getTerrain();
    const map: SiegeMap = { walkable: (x, y) => terrain.get(x, y) !== TERRAIN_MASK_WALL, barriers: [], solid: [], towers: [], vital: [], spawns: 0 };
    let towerEnergy = 0;
    let stored = 0;
    for (const s of room.find(FIND_STRUCTURES)) {
      const at = { x: s.pos.x, y: s.pos.y };
      if (s.structureType === STRUCTURE_RAMPART) {
        // A rampart open to everyone can be walked through.
        if (!(s as StructureRampart).isPublic || (s as StructureRampart).my) map.barriers.push({ ...at, hits: s.hits });
        continue;
      }
      if (s.structureType === STRUCTURE_WALL) {
        // Walls of a novice or respawn area have no hits and cannot be broken.
        if (s.hits > 0) map.barriers.push({ ...at, hits: s.hits });
        else map.solid.push(at);
        continue;
      }
      if (s.structureType === STRUCTURE_ROAD || s.structureType === STRUCTURE_CONTAINER) continue;
      map.solid.push(at);
      if (s.structureType === STRUCTURE_TOWER) {
        map.towers.push(at);
        towerEnergy += (s as StructureTower).store.getUsedCapacity(RESOURCE_ENERGY);
      }
      if (s.structureType === STRUCTURE_SPAWN) map.spawns++;
      if (s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_TERMINAL) stored += (s as StructureStorage).store.getUsedCapacity(RESOURCE_ENERGY);
      if (s.structureType === STRUCTURE_TOWER || s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_TERMINAL)
        map.vital.push({ ...at, type: s.structureType, hits: s.hits });
    }
    for (const src of room.find(FIND_SOURCES)) map.solid.push({ x: src.pos.x, y: src.pos.y });
    for (const m of room.find(FIND_MINERALS)) map.solid.push({ x: m.pos.x, y: m.pos.y });

    const controller = room.controller;
    // The owner's creeps: those that can fight, and those that can mend
    // the wall while it is being broken (100 hits a WORK part a tick).
    const defenders: Unit[] = [];
    let builders = 0;
    let mending = 0;
    let shots = 0;
    const blows: number[] = [];
    const brawlers: Array<{ blow: number; hits: number }> = [];
    for (const c of controller?.owner ? room.find(FIND_HOSTILE_CREEPS) : []) {
      if (c.owner.username !== controller!.owner!.username) continue;
      const u = SiegeAdapter.unit(c, 0);
      const work = BattleSim.parts(u, "work");
      if (work > 0 && c.body.some((p) => p.type === "carry")) {
        builders++;
        mending += work * 100;
      }
      const attack = BattleSim.parts(u, "attack") * 30;
      const ranged = BattleSim.parts(u, "ranged") * 10;
      if (attack + ranged === 0) continue;
      defenders.push(u);
      if (attack > 0) blows.push(attack);
      if (attack > 0) brawlers.push({ blow: attack, hits: c.hitsMax });
      shots += ranged;
    }
    // WORK parts are the ceiling, energy the limit: mending costs one
    // energy for 100 hits, and the room has what its sources earn (10 a
    // tick each) and what is stored, spread over a squad's working
    // time. Without this every miner and upgrader counted as mending
    // the wall at full rate, and a level 4 room looked unbreakable to a
    // level 8 squad (seen in self-play).
    const fed = (room.find(FIND_SOURCES).length * 10 + stored / Tuning.SIEGE_WORKING_TICKS) * 100;
    mending = Math.min(mending, Math.round(fed));
    if (mending > 0) map.repair = mending;
    if (defenders.length > 0) {
      map.armed = defenders.length;
      map.shots = shots;
      // Two melee creeps at most reach one front creep from their wall.
      map.melee = blows.sort((a, b) => b - a).slice(0, 2).reduce((sum, d) => sum + d, 0);
      map.sortie = brawlers.sort((a, b) => b.blow - a.blow).slice(0, 2).reduce((sum, d) => sum + d.hits, 0);
    }
    const powerCreeps = room.find(FIND_POWER_CREEPS).length;
    const powerOn = controller?.isPowerEnabled === true;
    if (powerOn && powerCreeps > 0) {
      map.towerFactor = Tuning.SIEGE_POWER_TOWER;
      map.spawns *= Tuning.SIEGE_POWER_SPAWN;
    }
    // What is seen beats what is feared: a tower shows the power on it
    // (10% more damage a level), a wall shows that it is held untouchable.
    const fortified: Array<{ x: number; y: number }> = [];
    let seenTower = 0;
    for (const s of room.find(FIND_STRUCTURES)) {
      for (const e of s.effects ?? []) {
        if (e.effect === PWR_OPERATE_TOWER && s.structureType === STRUCTURE_TOWER) seenTower = Math.max(seenTower, 1 + 0.1 * ((e as PowerEffect).level ?? 5));
        if (e.effect === PWR_FORTIFY) fortified.push({ x: s.pos.x, y: s.pos.y });
      }
    }
    if (seenTower > 0) map.towerFactor = seenTower;
    if (controller) map.solid.push({ x: controller.pos.x, y: controller.pos.y });

    let strongest = 0;
    let weakest = Infinity;
    for (const b of map.barriers) {
      strongest = Math.max(strongest, b.hits);
      weakest = Math.min(weakest, b.hits);
    }
    return {
      room: room.name,
      owner: controller?.owner?.username,
      level: controller?.level ?? 0,
      map,
      towerEnergy,
      stored,
      sources: room.find(FIND_SOURCES).length,
      fortified,
      safeMode: controller?.safeMode ?? 0,
      safeModes: controller?.safeModeAvailable ?? 0,
      safeModeCooldown: controller?.safeModeCooldown ?? 0,
      controllerOpen: false, // filled in by the report, which already walks the room
      powerOn,
      powerCreeps,
      defenders,
      builders,
      strongest,
      weakest: Number.isFinite(weakest) ? weakest : 0,
    };
  }
}
