// One tick's view of a room. Looking things up in the game costs CPU, and
// several processes ask the same questions, so each answer is found once per
// tick and shared.
//
// The view also keeps two running tallies so creeps do not all rush the same
// target: energy already spoken for at a pickup point ("reserved"), and
// energy already on its way to a recipient ("incoming"). Both start from the
// tasks creeps are carrying out and grow as new tasks are handed out.
export class RoomView {
  private static cache = new Map<string, RoomView>();
  private static cacheTick = -1;
  private static spots = new Map<string, number>();

  // Drops what was learned about terrain. Only tests need this: they build
  // many different worlds whose objects reuse the same ids.
  static forgetTerrain(): void {
    RoomView.spots.clear();
  }

  static of(room: Room): RoomView {
    if (RoomView.cacheTick !== Game.time) {
      RoomView.cache.clear();
      RoomView.cacheTick = Game.time;
    }
    let view = RoomView.cache.get(room.name);
    if (!view) {
      view = new RoomView(room);
      RoomView.cache.set(room.name, view);
    }
    return view;
  }

  private found = new Map<number, unknown[]>();
  private reservedMap?: Map<string, number>;
  private incomingMap?: Map<string, number>;
  private harvesterMap?: Map<string, number>;

  private constructor(readonly room: Room) {}

  private find<T>(type: number): T[] {
    let list = this.found.get(type);
    if (!list) {
      list = this.room.find(type as FindConstant) as unknown[];
      this.found.set(type, list);
    }
    return list as T[];
  }

  get sources(): Source[] {
    return this.find<Source>(FIND_SOURCES).sort((a, b) => a.id.localeCompare(b.id));
  }
  get structures(): AnyStructure[] {
    return this.find<AnyStructure>(FIND_STRUCTURES);
  }
  get sites(): ConstructionSite[] {
    return this.find<ConstructionSite>(FIND_MY_CONSTRUCTION_SITES);
  }
  get dropped(): Resource[] {
    return this.find<Resource>(FIND_DROPPED_RESOURCES).filter((r) => r.resourceType === RESOURCE_ENERGY);
  }
  get tombstones(): Tombstone[] {
    return this.find<Tombstone>(FIND_TOMBSTONES);
  }
  get ruins(): Ruin[] {
    return this.find<Ruin>(FIND_RUINS);
  }
  // Buildings another player left in a room that is now ours, with
  // energy in them. We cannot use them, but we can take what they hold,
  // unless one of that player's ramparts still covers the tile.
  get loot(): AnyStoreStructure[] {
    if (!this.room.controller?.my) return [];
    const foreign = this.structures.filter((s) => (s as OwnedStructure).owner !== undefined && (s as OwnedStructure).my === false);
    if (foreign.length === 0) return [];
    const covered = new Set(foreign.filter((s) => s.structureType === STRUCTURE_RAMPART && !(s as StructureRampart).isPublic).map((s) => s.pos.x * 50 + s.pos.y));
    return foreign.filter(
      (s) => (s.structureType as string) !== "nuker" && ((s as AnyStoreStructure).store?.[RESOURCE_ENERGY] ?? 0) > 0 && !covered.has(s.pos.x * 50 + s.pos.y),
    ) as AnyStoreStructure[];
  }
  // Creeps of other players, without those of league members.
  // An ally's army passing through, or waiting here, is not a threat:
  // no defenders, no tower fire, no siege footing, nobody flees. An ally
  // who really attacks loses the mark (conduct/Conduct.ts) and is then
  // listed here again.
  get hostiles(): Creep[] {
    const players = Memory.players;
    const all = this.find<Creep>(FIND_HOSTILE_CREEPS);
    if (!players) return all;
    return all.filter((creep) => players[creep.owner.username]?.league !== true);
  }
  // League members' creeps in the room.
  get allied(): Creep[] {
    const players = Memory.players;
    if (!players) return [];
    return this.find<Creep>(FIND_HOSTILE_CREEPS).filter((creep) => players[creep.owner.username]?.league === true);
  }
  get myCreeps(): Creep[] {
    return this.find<Creep>(FIND_MY_CREEPS);
  }

  private ofType<T extends AnyStructure>(type: StructureConstant): T[] {
    return this.structures.filter((s) => s.structureType === type) as T[];
  }
  get spawns(): StructureSpawn[] {
    return this.ofType<StructureSpawn>(STRUCTURE_SPAWN).filter((s) => s.my);
  }
  get extensions(): StructureExtension[] {
    return this.ofType<StructureExtension>(STRUCTURE_EXTENSION).filter((s) => s.my);
  }
  get towers(): StructureTower[] {
    return this.ofType<StructureTower>(STRUCTURE_TOWER).filter((s) => s.my);
  }
  get containers(): StructureContainer[] {
    return this.ofType<StructureContainer>(STRUCTURE_CONTAINER);
  }
  // Containers beside a source: where miners drop what they dig.
  get sourceContainers(): StructureContainer[] {
    const hub = this.hub;
    return this.containers.filter(
      (c) => this.sources.some((s) => c.pos.isNearTo(s)) && !(hub && c.pos.x === hub.x && c.pos.y === hub.y),
    );
  }
  // The container near the controller that upgraders draw from, if built.
  get controllerContainer(): StructureContainer | undefined {
    const controller = this.room.controller;
    if (!controller) return undefined;
    const hub = this.hub;
    return this.containers.find(
      (c) =>
        c.pos.getRangeTo(controller) <= 3 &&
        !this.sources.some((s) => c.pos.isNearTo(s)) &&
        !(hub && c.pos.x === hub.x && c.pos.y === hub.y),
    );
  }
  // The colony's drop-off point, once the build process has planned it.
  get hub(): HubMemory | undefined {
    return Memory.colonies?.[this.room.name]?.hub;
  }
  // The container at the drop-off point, if built.
  get hubContainer(): StructureContainer | undefined {
    const hub = this.hub;
    return hub ? this.containers.find((c) => c.pos.x === hub.x && c.pos.y === hub.y) : undefined;
  }
  // The drop-off container once storage stands beside it: still emptied,
  // no longer filled or mended, and left to wear out.
  get retiredBox(): StructureContainer | undefined {
    return this.storage ? this.hubContainer : undefined;
  }
  // A container no longer filled or mended: its job has been taken over.
  isRetired(id: string): boolean {
    return id === this.retiredBox?.id || (this.controllerLink !== undefined && this.secondFeed === undefined && id === this.controllerContainer?.id);
  }
  // The container by the controller once the controller's link works:
  // a second place to feed standard upgraders from, by hauler, for
  // those the links cannot keep working. Not at level 8, where one
  // upgrader does all the game allows.
  get secondFeed(): StructureContainer | undefined {
    if (!this.controllerLink || (this.room.controller?.level ?? 0) >= 8) return undefined;
    return this.controllerContainer;
  }
  get links(): StructureLink[] {
    return this.ofType<StructureLink>(STRUCTURE_LINK).filter((s) => s.my);
  }
  // The link beside storage, which sends energy out to the others.
  get hubLink(): StructureLink | undefined {
    const core = Memory.colonies?.[this.room.name]?.core;
    return core ? this.links.find((l) => l.pos.x === core.lx && l.pos.y === core.ly) : undefined;
  }
  // The link by the controller that upgraders draw from. It only counts
  // once the link beside storage stands too: alone it receives nothing.
  get controllerLink(): StructureLink | undefined {
    const at = Memory.colonies?.[this.room.name]?.clink;
    if (!at || !this.hubLink) return undefined;
    return this.links.find((l) => l.pos.x === at.x && l.pos.y === at.y);
  }
  // The link beside a source's digging tile, once the link beside
  // storage stands too: alone it could send nowhere.
  sourceLink(sourceId: string): StructureLink | undefined {
    const at = Memory.colonies?.[this.room.name]?.slinks?.[sourceId];
    if (!at || !at.ok || !this.hubLink) return undefined;
    return this.links.find((l) => l.pos.x === at.x && l.pos.y === at.y);
  }
  get sourceLinks(): StructureLink[] {
    return this.sources.map((s) => this.sourceLink(s.id)).filter((l): l is StructureLink => l !== undefined);
  }
  get storage(): StructureStorage | undefined {
    return this.room.storage && this.room.storage.my ? this.room.storage : undefined;
  }

  // Energy at a pickup point that some creep is already coming for.
  reserved(id: string): number {
    this.tally();
    return this.reservedMap!.get(id) ?? 0;
  }
  claim(id: string, amount: number): void {
    this.tally();
    this.reservedMap!.set(id, this.reserved(id) + amount);
  }

  // Energy some creep is already bringing to a recipient.
  incoming(id: string): number {
    this.tally();
    return this.incomingMap!.get(id) ?? 0;
  }
  promise(id: string, amount: number): void {
    this.tally();
    this.incomingMap!.set(id, this.incoming(id) + amount);
  }

  // How many creeps are heading to dig at a source.
  harvesters(id: string): number {
    this.tally();
    return this.harvesterMap!.get(id) ?? 0;
  }
  addHarvester(id: string): void {
    this.tally();
    this.harvesterMap!.set(id, this.harvesters(id) + 1);
  }

  // Walkable tiles next to a source: how many creeps can dig it at once.
  // Terrain never changes, so this is worked out once.
  spotsAt(source: Source): number {
    const cached = RoomView.spots.get(source.id);
    if (cached !== undefined) return cached;
    const terrain = this.room.getTerrain();
    let count = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        if (terrain.get(source.pos.x + dx, source.pos.y + dy) !== TERRAIN_MASK_WALL) count++;
      }
    }
    RoomView.spots.set(source.id, count);
    return count;
  }

  private tally(): void {
    if (this.reservedMap) return;
    this.reservedMap = new Map();
    this.incomingMap = new Map();
    this.harvesterMap = new Map();
    for (const creep of Object.values(Game.creeps)) {
      const task = creep.memory.task;
      // A miner owns a digging spot at its source even in a tick where it
      // has no task yet.
      if (creep.memory.role === "miner" && creep.memory.src && task?.t !== "mine") {
        this.harvesterMap.set(creep.memory.src, (this.harvesterMap.get(creep.memory.src) ?? 0) + 1);
      }
      if (!task) continue;
      if (task.t === "withdraw" || task.t === "pickup") {
        this.reservedMap.set(task.id, (this.reservedMap.get(task.id) ?? 0) + creep.store.getFreeCapacity());
      } else if (task.t === "transfer") {
        this.incomingMap.set(task.id, (this.incomingMap.get(task.id) ?? 0) + creep.store[RESOURCE_ENERGY]);
      } else if (task.t === "harvest" || task.t === "mine") {
        this.harvesterMap.set(task.id, (this.harvesterMap.get(task.id) ?? 0) + 1);
      }
    }
  }
}
