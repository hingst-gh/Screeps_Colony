import { Thrift } from "../../kernel/Thrift";
import { Conduct } from "../../conduct/Conduct";
import { Mover } from "../../movement/Mover";
import { ColonyStore } from "../../colony/ColonyStore";
import { SpawnLedger } from "../../colony/SpawnLedger";
import { SpawnReport } from "../../colony/SpawnReport";
import { CpuAccount } from "../../kernel/CpuAccount";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Duty, WorkerDuties } from "../../creeps/WorkerDuties";
import { Matcher } from "../../hauling/Matcher";
import { Candidate, OutpostPlan } from "../../outposts/OutpostPlan";
import { RemoteEstimate, RemotePlan, RoadChoice } from "../../outposts/RemotePlan";
import { ReservePlan } from "../../outposts/ReservePlan";
import { Route, Routes, RouteTile } from "../../outposts/Routes";
import { KeeperPlan } from "../../keepers/KeeperPlan";
import { KeeperWatch } from "../../keepers/KeeperWatch";
import { Intel } from "../../world/Intel";
import { RoomView } from "../../world/RoomView";
import { SafeRoute } from "../../world/SafeRoute";
import { WorldPos } from "../../world/WorldPos";
import { ColonyChild } from "./ColonyChild";
import { ScoutProcess } from "./ScoutProcess";

// Harvests sources in neighbouring rooms for a colony whose own room has
// too few. It decides how many remote sources the colony should have,
// picks them from what the scout has seen, keeps harvesters on each, and
// pulls them home when armed enemies show up there.
//
// Each remote source gets one miner, which walks there and digs for the
// rest of its life, and haulers that carry what it digs to the colony's
// drop-off point: storage, or until that is built the container beside
// where storage will stand. Reserving a room, guarding it and roads are
// later additions to this same arrangement.
// Whether a source's road is complete, so its haulers walk at road speed.
const paved = (s: RemoteSourceMemory): boolean => !!s.road?.ok && s.road.left === 0;

// Swamp tiles a source's creeps still have to wade through.
const slowed = (s: RemoteSourceMemory): number => (paved(s) ? 0 : s.swamp ?? 0);

export class OutpostsProcess extends ColonyChild {
  static readonly TYPE = "outposts";
  // The last judging of each colony's candidates, in the heap.
  private static judged = new Map<string, { at: number; key: string; candidates: Candidate[]; verdicts: string[]; lair: Map<string, RemoteEstimate>; watch: string[]; plan?: { building?: string; tiles: RouteTile[] } }>();
  static forgetJudged(): void {
    OutpostsProcess.judged.clear();
  }
  // With a container or storage at the drop-off point everything goes in
  // there. Without one, energy on the ground decays, so the spawn and
  // extensions are topped up on the way and only the rest is put down.
  private static readonly BOXED: Duty[] = ["hub", "fill", "ground"];
  private static readonly UNBOXED: Duty[] = ["fill", "ground"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const lap = CpuAccount.laps("outposts");
    const home = this.roomName;
    const spawn = view.spawns[0];
    let wanted = spawn ? OutpostPlan.wanted(this.stage, view.sources.length) : 0;
    const current = this.colony.outposts?.sources ?? [];

    // Keep the notes on rooms we work in fresh every tick: this is also
    // what notices armed enemies arriving.
    for (const room of new Set(current.map((s) => s.room))) {
      const visible = Game.rooms[room];
      if (visible) Intel.observe(visible);
    }

    const capacity = view.room.energyCapacityAvailable;
    const minerBody = Bodies.build("remoteMiner", capacity);
    // A source in a room we have reserved holds twice as much and gets
    // the bigger miner. Unreserved sources hold SOURCE_ENERGY_NEUTRAL_CAPACITY.
    const bigMinerBody = Bodies.build("reservedMiner", capacity);
    const reserverBody = Bodies.build("reserver", capacity);
    const before = this.colony.outposts?.reserve ?? {};
    // Source Keeper rooms: the hunter this colony could make, the ticks
    // of each refill its fight keeps a miner off the source, and the
    // miner sized for that. No hunter, no keeper room.
    const lairRoom = (room: string): boolean => (Intel.of(room)?.lairs ?? 0) > 0;
    const hunter = KeeperPlan.hunter(capacity, Tuning.KEEPER_LAIRS_PLANNED);
    const away = hunter ? KeeperPlan.away(hunter.duel) : 0;
    const lairMinerBody = hunter ? KeeperPlan.miner(capacity, away) : [];
    const keeperGate: true | string =
      hunter && lairMinerBody.length > 0 && view.storage
        ? true
        : `it is a Source Keeper room, and ${hunter ? "the colony has no storage yet" : `the spawn cannot make a creep that beats a keeper with ${capacity} energy (it takes level 6, for a pair of them)`}`;
    // The rooms in the middle of a sector have no keepers, and their
    // sources hold as much as a keeper's. The miner for a reserved room
    // leaves a tenth of that in the ground, so they get the keeper room's
    // miner, sized for standing at the source the whole time.
    const richBody = KeeperPlan.miner(capacity, 0);
    const rich = (held: number): boolean => held > SOURCE_ENERGY_CAPACITY && richBody.filter((p) => p === "work").length > bigMinerBody.filter((p) => p === "work").length;
    // A source is judged with the miner that fits what it holds now.
    const minerFor = (room: string, held: number): BodyPartConstant[] =>
      lairRoom(room) ? lairMinerBody : rich(held) ? richBody : held > SOURCE_ENERGY_NEUTRAL_CAPACITY ? bigMinerBody : minerBody;
    const haulerBody = Bodies.build("hauler", capacity);
    const roadHaulerBody = Bodies.build("roadHauler", capacity);
    // From stage 2: as many as the spawn's free time and the CPU carry.
    if (spawn && this.stage >= 2) {
      const spawns = Math.max(1, view.spawns.length);
      const free = Tuning.SPAWN_BUSY_MAX - SpawnReport.plannedWithoutRemotes(home, capacity, spawns);
      const crew = ((minerBody.length + Tuning.REMOTE_USUAL_HAULERS * haulerBody.length) * CREEP_SPAWN_TIME) / CREEP_LIFE_TIME / spawns;
      const cpu = CpuAccount.headroom();
      const base = wanted;
      // Counted two ways, and the smaller holds: crews of a usual size
      // into the time the room's own creeps leave, and the sources held
      // plus what is left after the crews as they really are (a far
      // source takes four haulers and a reserver, not three haulers).
      // The first alone took a third source at W26S23 when the count
      // touched 3 for a moment; its spawn was then 90% busy (seen live).
      // A crew is counted at what this colony's crews really take,
      // where it has any: near sources need two haulers and no
      // reserver, far ones four and one, and the usual size fits
      // neither. (Seen live: W26S23, two crews at 12% of its spawn's
      // time each, 57% planned in all, and a source 69 tiles off left
      // undug because a third crew was counted at 18%.) Never under
      // half the usual size, should the wishes be missing for a tick.
      const remotes = SpawnReport.plannedRemotes(home, capacity, spawns);
      const slots = OutpostPlan.crewSlots(free, remotes, current.length, crew);
      const cpuSlots = cpu === undefined ? undefined : current.length + cpu / Tuning.REMOTE_SOURCE_CPU;
      // A source once taken is kept, so one more is only taken when the
      // spawn's free time has carried it for a while without a break.
      // The count jumps for a tick or two when the wishes it is made
      // from are missing (after new code is loaded, or between a crew's
      // death and its replacement being asked for), and one such tick
      // was enough. (Seen live: W26S21 took a third source while its own
      // count said two; its spawn was then 76% busy.)
      const count = OutpostPlan.wantedSteady(base, current.length, slots, cpuSlots, this.state.moreSince as number | undefined, Game.time);
      wanted = count.wanted;
      if (count.since === undefined) delete this.state.moreSince;
      else this.state.moreSince = count.since;
      const waiting = count.waited === undefined ? "" : `; one more is taken once the spawn's free time has carried it for ${Tuning.REMOTE_MORE_STEADY_TICKS} ticks without a break (${count.waited} so far)`;
      this.state.wantedWhy = `${wanted} remote sources wanted: the income target asks for ${base}, the spawn's free time carries about ${Math.max(0, Math.floor(slots))} crews${cpu === undefined ? "" : `, the free CPU ${Math.max(0, Math.floor(current.length + cpu / Tuning.REMOTE_SOURCE_CPU))} sources`}${waiting}.`;
      // Not past what the income target asks for while the sources
      // worked have not earned their keep on the books.
      const kept = this.colony.ledger ? SpawnLedger.totals(this.colony.ledger, Game.time) : undefined;
      if (kept && wanted > Math.max(base, current.length)) {
        const remote = Object.entries(kept.jobs).filter(([job]) => job.startsWith("remote:"));
        const cost = remote.reduce((sum, [, j]) => sum + j.e, 0);
        const got = remote.reduce((sum, [, j]) => sum + j.got, 0);
        if (!OutpostPlan.proven(cost, got, kept.ticks)) {
          wanted = Math.max(base, current.length);
          this.state.wantedWhy = `${wanted} remote sources wanted, no more for now: in the last ${kept.ticks} ticks the remote crews cost ${cost} energy and brought home ${got}. More are looked for once they have brought home what they cost.`;
        }
      }
    } else delete this.state.wantedWhy;
    // A room without storage can only use what it spends as it comes.
    // When energy piles up unused there, more remote sources add spawn
    // time and CPU for nothing: none is added, and with twice as much
    // one is given up, at most one in a miner's life. (Seen live: a
    // level 2 room with 12,000 lying about, 13 remote haulers bringing
    // more, and 8 remote sources wanted.)
    if (!view.storage && wanted > 0) {
      const unused =
        view.dropped.reduce((sum, r) => sum + (r.resourceType === RESOURCE_ENERGY ? r.amount : 0), 0) +
        view.structures.reduce((sum, x) => sum + (x.structureType === STRUCTURE_CONTAINER ? (x as StructureContainer).store[RESOURCE_ENERGY] : 0), 0);
      // After a source was given up for this, the lower number holds
      // for a miner's life even when the pile is gone: taking the
      // source straight back costs a crew each time. (Seen live: a
      // source dropped and restarted within 500 ticks.)
      const held = this.state.glutDrop as { n: number; t: number } | undefined;
      const holding = held !== undefined && held.t > 0 && Game.time - held.t < Tuning.REMOTE_UNPAID_TICKS;
      if (unused < Tuning.REMOTE_GLUT_ENERGY && !holding) delete this.state.glutDrop;
      else {
        let drop = held ?? { n: 0, t: 0 };
        if (unused >= 2 * Tuning.REMOTE_GLUT_ENERGY && current.length > 0 && Game.time - drop.t >= Tuning.REMOTE_UNPAID_TICKS) {
          // The source with the lowest return is wound down: its crew
          // works on until it dies of age and is not replaced. Taking
          // the crew apart at once threw away creeps with nearly their
          // whole life left, at a source that paid three times its
          // cost (seen live).
          const least = [...current].sort((a, b) => a.ratio - b.ratio)[0];
          drop = { n: current.length, t: Game.time };
          this.state.wind = least.id;
          this.decide(`Winding down the source at ${least.x},${least.y} in ${least.room}: ${unused} energy lies unused in ${home}, so its crew is not replaced for ${Tuning.REMOTE_UNPAID_TICKS} ticks. The creeps it has work on until they die`);
        }
        this.state.glutDrop = drop;
        const most = current.length;
        if (wanted > most) {
          wanted = most;
          this.state.wantedWhy = unused < Tuning.REMOTE_GLUT_ENERGY ? `${wanted} remote sources wanted, no more for now: one is being wound down since tick ${drop.t} because energy lay unused in this room, and that holds for ${Tuning.REMOTE_UNPAID_TICKS} ticks.` : `${wanted} remote sources wanted, no more for now: ${unused} energy lies unused in this room, which has no storage to keep it in. More are taken on once it is under ${Tuning.REMOTE_GLUT_ENERGY}; with over ${2 * Tuning.REMOTE_GLUT_ENERGY} one is given up, at most one in ${Tuning.REMOTE_UNPAID_TICKS} ticks.`;
        }
      }
    } else delete this.state.glutDrop;
    const beforeThrift = wanted;
    wanted = Thrift.remotes(wanted);
    if (wanted < beforeThrift) this.state.wantedWhy = `${wanted} remote sources wanted instead of ${beforeThrift}: the account is short of CPU (thrift level ${Thrift.level()}, see thrift())`;
    const boxed = view.storage !== undefined || view.hubContainer !== undefined;
    const hub = view.hub;
    const dropOff = hub && spawn ? new RoomPosition(hub.x, hub.y, home) : spawn?.pos;
    // The return a source is judged on: a container under the miner, no road.
    const plain = { boxed, container: true };
    const routeTo = (room: string, x: number, y: number, maxRooms?: number): Route | null =>
      dropOff ? Routes.between(dropOff, new RoomPosition(x, y, room), maxRooms) : null;
    const verdicts: string[] = [];
    const candidates: Candidate[] = [];
    // The forecast of each keeper room source, by source id.
    const lairEstimates = new Map<string, RemoteEstimate>();
    // Remote sources compete on what is scarce: energy while making
    // creeps eats more of the income than the spawn's plan is full, spawn
    // time otherwise.
    const spawnCount = Math.max(1, view.spawns.length);
    const timeUse = SpawnReport.plannedWithoutRemotes(home, capacity, spawnCount) / Tuning.SPAWN_BUSY_MAX;
    const books = this.colony.ledger ? SpawnLedger.totals(this.colony.ledger, Game.time) : undefined;
    const spent = books ? Object.values(books.jobs).reduce((sum, j) => sum + j.e, 0) : 0;
    const cameIn = books ? books.home + Object.values(books.jobs).reduce((sum, j) => sum + j.got, 0) : 0;
    const scarce = OutpostPlan.scarce(timeUse, cameIn > 0 ? spent / cameIn : undefined);
    this.state.scarce = scarce;
    lap("bodies and counts");
    // RULE: the judging below is kept for REMOTE_JUDGE_TICKS and made
    // afresh sooner only when what it rests on changes.
    const judgeKey = [wanted, capacity, scarce, boxed, this.stage, dropOff ? `${dropOff.x},${dropOff.y}` : "", current.map((s) => `${s.id}${Intel.unsafe(s.room) ? "!" : ""}`).join(",")].join("|");
    const kept = OutpostsProcess.judged.get(home);
    const judgedFresh = kept !== undefined && kept.key === judgeKey && Game.time - kept.at < Tuning.REMOTE_JUDGE_TICKS && Game.time >= kept.at;
    if (judgedFresh && kept) {
      for (const c of kept.candidates) candidates.push({ ...c });
      verdicts.push(...kept.verdicts);
      for (const [id, e] of kept.lair) lairEstimates.set(id, e);
      this.state.watch = [...kept.watch];
    } else if (wanted > 0 && spawn && dropOff) {
      let routesPending = false;
      const me = spawn.owner.username;
      const enemies = [...new Set([...Conduct.atWar(), ...Object.keys(Memory.players ?? {}).filter((p) => Conduct.isHostile(p))])];
      const allies = Conduct.leaguers();
      // Every room on record is a candidate, next door or not: the
      // forecast return decides, and it falls with every tile of the
      // walk. The only limit is that same sum: a room so far off that a
      // full source at the nearest possible tile would not pay is not
      // looked into further.
      const near = ScoutProcess.neighbours(home);
      const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
      let reachTiles = 0;
      for (let d = 50; d <= 600; d += 50) {
        if (!RemotePlan.estimate(d, SOURCE_ENERGY_CAPACITY, bigMinerBody, haulerBody, plain).pays) break;
        reachTiles = d;
      }
      this.state.reach = reachTiles;
      const apart = (room: string): number => WorldPos.roomsApart(home, room);
      const rooms = [...new Set([...near, ...Object.keys(Intel.all())])]
        .filter((room) => room !== home && (near.includes(room) || ((apart(room) - 1) * 50 < reachTiles && status(room) === status(home))))
        .sort((x, y) => Number(near.includes(y)) - Number(near.includes(x)) || apart(x) - apart(y) || x.localeCompare(y));
      // Rooms beyond next door worth a scout's regular visit: one of
      // their sources could pay.
      const watch: string[] = [];
      this.state.watch = watch;
      let searches = Tuning.REMOTE_ROUTE_SEARCHES;
      for (const room of rooms) {
        const adjacent = near.includes(room);
        const intel = Intel.of(room);
        const inUse = current.some((s) => s.room === room);
        // The best this room could do: its nearest source, as the crow flies.
        const promising =
          !!intel &&
          intel.sources.some((source) => RemotePlan.estimate(WorldPos.range(dropOff, { x: source.x, y: source.y, roomName: room }), source.capacity, minerFor(room, source.capacity), haulerBody, plain).pays);
        if (!adjacent && !inUse && !promising) continue;
        if (!adjacent && intel && !intel.owner) watch.push(room);
        const refusal = (Memory.nogo ?? []).includes(room)
          ? "it is on the league's no-go list"
          : OutpostPlan.refusal(intel, me, Game.time, inUse, enemies, allies.length > 0 ? { allies, agreed: (Memory.agreed ?? []).includes(room), shared: (Memory.shared ?? []).includes(room) } : undefined, keeperGate);
        // A room we leave to a league member though it would pay: kept
        // as a wish, so the owner can ask them for it.
        if (refusal?.startsWith("our ally") && intel && (adjacent || promising)) {
          (Memory.wanted ??= {})[room] = { at: Game.time, why: `to harvest from ${home}: ${adjacent ? "next door" : `${apart(room)} rooms away`}, ${intel.sources.length} source${intel.sources.length === 1 ? "" : "s"}; ${refusal}` };
        }
        if (refusal || !intel) {
          verdicts.push(`${room}: not used, ${refusal}`);
          continue;
        }
        const keepers = intel.lairs > 0;
        const firstOfRoom = candidates.length;
        const roomEstimates: RemoteEstimate[] = [];
        for (const source of intel.sources) {
          const used = current.some((c) => c.id === source.id);
          const direct = WorldPos.range(dropOff, { x: source.x, y: source.y, roomName: room });
          let via: string[] = [];
          if (!adjacent) {
            if (!used && !RemotePlan.estimate(direct, source.capacity, minerFor(room, source.capacity), haulerBody, plain).pays) continue;
            // Finding the way through several rooms costs CPU: a few a
            // tick, and each is remembered for 500 ticks.
            const there = new RoomPosition(source.x, source.y, room);
            if (!used && !Routes.known(dropOff, there) && searches-- <= 0) {
              routesPending = true;
              verdicts.push(`${room} source at ${source.x},${source.y}: could pay as the crow flies (${direct} tiles); the walking route is being worked out`);
              continue;
            }
          }
          // The real walking route when one is found; a rough guess if not.
          const route = routeTo(room, source.x, source.y, adjacent ? undefined : 2 * apart(room) + 2);
          if (!adjacent) {
            if (!route) {
              verdicts.push(`${room} source at ${source.x},${source.y}: not used, no walking route to it was found`);
              continue;
            }
            via = [...new Set(route.tiles.map((t) => t.roomName))].filter((r) => r !== home && r !== room);
            const shut = via.find((r) => !SafeRoute.passable(home, r));
            if (shut) {
              verdicts.push(`${room} source at ${source.x},${source.y}: not used, the way there crosses ${shut}, which our crews do not walk through`);
              continue;
            }
          }
          const distance = route
            ? route.tiles.length
            : Math.ceil(WorldPos.range(dropOff, { x: source.x, y: source.y, roomName: room }) * Tuning.HAUL_DETOUR);
          // One colony of ours works a source: the nearer one.
          const mineNow = current.find((c) => c.id === source.id);
          const sister = OutpostPlan.leaveTo(
            home,
            distance,
            !!mineNow,
            !!mineNow?.road?.kept,
            Object.keys(Memory.colonies ?? {})
              .filter((name) => name !== home && Game.rooms[name]?.controller?.my)
              .map((name) => {
                const theirs = Memory.colonies![name].outposts;
                const works = theirs?.sources.find((s) => s.id === source.id);
                // A source on a sister's list counts as worked by it only
                // once one of its creeps is on it, and a sister is only
                // handed a source it could crew. (Seen live: a source
                // passed to a new colony with a 550 spawn busy making
                // settlers, and nobody dug it, while this spawn idled.)
                const crewed = works !== undefined && Object.values(Game.creeps).some((c) => c.memory.colony === name && c.memory.src === source.id);
                const able = (Game.rooms[name]?.energyCapacityAvailable ?? 0) >= Tuning.EXPAND_PARENT_CAPACITY;
                return { colony: name, works: crewed ? works?.distance : undefined, kept: works?.road?.kept, left: works?.road?.left, near: theirs?.near?.[source.id], free: able && !!theirs && theirs.wanted > theirs.sources.length };
              }),
            undefined,
            mineNow?.road?.left ?? 0,
          );
          if (sister) {
            verdicts.push(`${room} source at ${source.x},${source.y}: about ${distance} tiles from here; left to our colony ${sister}, which works it or is nearer`);
            continue;
          }
          // Swamp on the way with no road on it slows every trip.
          const swamp = route ? route.tiles.filter((t) => t.swamp && !this.hasRoad(t)).length : 0;
          // Shared with another player's diggers: count only our part.
          const full = minerFor(room, source.capacity).filter((p) => p === "work").length;
          const theirs = source.p && !enemies.includes(source.p) ? source.o ?? 0 : 0;
          // Beside a keeper the miner stands clear for part of each
          // refill, and the source gives what it digs in the rest.
          const capacity = keepers ? KeeperPlan.yield(lairMinerBody, away) : OutpostPlan.ourCapacity(source.capacity, full, theirs);
          const miner = minerFor(room, capacity);
          const estimate = RemotePlan.estimate(distance, capacity, miner, haulerBody, { ...plain, swamp });
          const spawnTicks = (miner.length + estimate.haulers * haulerBody.length) * CREEP_SPAWN_TIME;
          const perSpawnTick = spawnTicks > 0 ? estimate.net / spawnTicks : 0;
          const score = scarce === "time" ? perSpawnTick : estimate.ratio;
          // A source being worked is not given up the moment it stops
          // paying: a reservation that lapses for a few ticks halves it,
          // and a crew sent home and made again costs far more than the
          // gap. Only one that has not paid for a miner's life is left.
          // (Seen live: a source stopped and started again 430 ticks
          // later, five new haulers ordered for it.)
          const unpaid = ((this.state.unpaid as Record<string, number> | undefined) ??= {});
          let pays = estimate.pays;
          if (pays || !mineNow) delete unpaid[source.id];
          else {
            unpaid[source.id] ??= Game.time;
            if (Game.time - unpaid[source.id] < Tuning.REMOTE_UNPAID_TICKS) pays = true;
          }
          candidates.push({ room, ...source, capacity, shared: theirs > 0 ? source.p : undefined, distance, swamp, via: via.length > 0 ? via : undefined, pays, score });
          roomEstimates.push(estimate);
          if (keepers) lairEstimates.set(source.id, estimate);
          verdicts.push(
            `${room} source at ${source.x},${source.y}: about ${distance} tiles from the drop-off point${via.length > 0 ? `, through ${via.join(" and ")}` : ""}${swamp > 0 ? `, ${swamp} of them swamp with no road` : ""}${theirs > 0 ? `. ${source.p} digs there too with ${theirs} WORK parts, so our part is ${capacity} of its ${source.capacity} energy, a tenth of what we dig set aside as a gift to them` : ""}. A miner and ${estimate.haulers} haulers cost ${Math.round(estimate.crew)}, upkeep of its container ${Math.round(estimate.upkeep)}, and they should bring home about ${Math.round(estimate.income)} in the miner's life, ${estimate.ratio.toFixed(1)} times that cost, a net ${perSpawnTick.toFixed(1)} energy per tick of spawn time` +
              (estimate.pays ? "" : `, under the ${Tuning.REMOTE_MIN_RETURN} needed`),
          );
        }
        // A keeper room is judged whole: the sources that would be
        // worked there, best first up to the number wanted, have to
        // carry the hunter between them. Each then competes with that
        // room's return, not its own.
        if (keepers && hunter && candidates.length > firstOfRoom) {
          const mine = candidates.slice(firstOfRoom);
          const order = roomEstimates.map((e, i) => ({ e, c: mine[i] })).sort((a, b) => b.e.ratio - a.e.ratio).slice(0, Math.max(1, wanted));
          const walk = RemotePlan.walk(Math.min(...order.map((o) => o.c.distance)), hunter.body, false);
          const verdict = KeeperPlan.room(order.map((o) => o.e), { cost: hunter.cost * hunter.count, parts: hunter.body.length * hunter.count }, walk, KeeperWatch.uptime.get(home));
          const spawnTicks = order.reduce((sum, o) => sum + (lairMinerBody.length + o.e.haulers * haulerBody.length) * CREEP_SPAWN_TIME, hunter.body.length * hunter.count * CREEP_SPAWN_TIME);
          for (const c of mine) {
            c.pays = c.pays && verdict.ok;
            c.score = scarce === "time" ? verdict.net / spawnTicks : verdict.ratio;
          }
          verdicts.push(
            `${room} is a Source Keeper room: its ${order.length} best ${order.length === 1 ? "source" : "sources"} with ${hunter.count === 2 ? "a pair of hunters" : "a hunter"} of ${hunter.cost * hunter.count} energy (${Math.round(verdict.hunting)} over a miner's life, counting the overlap) and ${Math.round(100 * (1 - (KeeperWatch.uptime.get(home) ?? Tuning.KEEPER_RAID_UPTIME)))}% of the income taken off for Invader raids return ${verdict.ratio.toFixed(1)} times the cost` +
              (verdict.ok ? "" : `, under the ${Tuning.REMOTE_MIN_RETURN} needed`),
          );
        }
      }
      // Kept for the next ticks, unless routes are still being worked
      // out: those take a few searches a tick until all are known.
      if (routesPending) OutpostsProcess.judged.delete(home);
      // A colony's first judging is dated back by a few ticks of its
      // own, so that the colonies do not all judge in the same tick.
      else OutpostsProcess.judged.set(home, { at: kept ? Game.time : Game.time - ([...home].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % Tuning.REMOTE_JUDGE_TICKS), key: judgeKey, candidates: candidates.map((c) => ({ ...c })), verdicts: [...verdicts], lair: new Map(lairEstimates), watch: [...(this.state.watch as string[] | undefined ?? [])] });
    }

    // Scouts keep the promising rooms beyond next door looked at.
    if (wanted > 0 && spawn && dropOff) ScoutProcess.watch(home, this.state.watch as string[] | undefined ?? []);
    if (verdicts.length > Tuning.REMOTE_VERDICT_LINES) {
      const more = verdicts.length - Tuning.REMOTE_VERDICT_LINES;
      verdicts.length = Tuning.REMOTE_VERDICT_LINES;
      verdicts.push(`...and ${more} more sources or rooms further off.`);
    }
    // A source whose road has been started is not given up for a better one.
    lap("judging candidates");
    // RULE: while the judging stands, so does what was made of it: the
    // sources chosen, their roads and the reserving are as written down
    // at the last judging.
    const routes = new Map<string, RouteTile[]>();
    let sources: RemoteSourceMemory[] = current;
    let reserve: { [room: string]: ReserveMemory } = before;
    let building: RemoteSourceMemory | undefined;
    const plan = judgedFresh && this.colony.outposts ? kept?.plan : undefined;
    if (plan) {
      building = sources.find((s) => s.id === plan.building);
      if (building) routes.set(building.id, plan.tiles);
    } else {
    const pinned = current.filter((s) => s.road?.kept).map((s) => s.id);
    let chosen = OutpostPlan.choose(candidates, wanted, current.map((s) => s.id), pinned);
    // A keeper room was judged with as many sources as are wanted. When
    // other sources took some of those places, the ones it did get have
    // to carry the hunter by themselves, or the room is left.
    if (hunter) {
      let dropped = false;
      for (const room of new Set(chosen.filter((c) => lairRoom(c.room)).map((c) => c.room))) {
        const got = chosen.filter((c) => c.room === room);
        const estimates = got.map((c) => lairEstimates.get(c.id)).filter((e): e is RemoteEstimate => e !== undefined);
        const walk = RemotePlan.walk(Math.min(...got.map((c) => c.distance)), hunter.body, false);
        const verdict = KeeperPlan.room(estimates, { cost: hunter.cost * hunter.count, parts: hunter.body.length * hunter.count }, walk, KeeperWatch.uptime.get(home));
        if (verdict.ok) continue;
        for (const c of candidates) if (c.room === room) c.pays = false;
        verdicts.push(`${room}: only ${got.length} of its sources would get a place, and ${got.length === 1 ? "it does" : "they do"} not carry the hunter (return ${verdict.ratio.toFixed(1)} times the cost), so the room is left.`);
        dropped = true;
      }
      if (dropped) chosen = OutpostPlan.choose(candidates, wanted, current.map((s) => s.id), pinned);
    }
    // For each chosen source: its return as it is worked, and whether a
    // road would keep that return up (gate 1). Building cost is left out
    // of the return; it only gives the payback time (gate 2).
    sources = chosen.map((c) => {
      const miner = minerFor(c.room, c.capacity);
      const without = RemotePlan.estimate(c.distance, c.capacity, miner, haulerBody, { ...plain, swamp: c.swamp });
      // RULE: in a room this colony reserves, the haulers are counted
      // for the full source even in the ticks the reservation has
      // lapsed and the source holds half. (Seen live: the count for one
      // source went 5, 3, 5 with the reservation, and a hauler with
      // 1,048 ticks left was taken apart while another was being made.)
      const held = this.colony.outposts?.reserve?.[c.room]?.ok && !c.shared && c.capacity < SOURCE_ENERGY_CAPACITY
        ? RemotePlan.estimate(c.distance, SOURCE_ENERGY_CAPACITY, bigMinerBody, haulerBody, { ...plain, swamp: c.swamp }).haulers
        : 0;
      const memory: RemoteSourceMemory = {
        room: c.room,
        id: c.id,
        x: c.x,
        y: c.y,
        spots: c.spots,
        capacity: c.capacity,
        distance: c.distance,
        swamp: c.swamp,
        shared: c.shared,
        via: c.via,
        haulers: this.steady(c.id, Math.max(without.haulers, held)),
        ratio: Math.round(without.ratio * 10) / 10,
      };
      const route = routeTo(c.room, c.x, c.y, c.via ? 2 * WorldPos.roomsApart(home, c.room) + 2 : undefined);
      if (!route) return memory;
      // Nothing can be built on a room's edge tiles.
      // Nor on a tile that holds another structure.
      const tiles = route.tiles.filter((t) => t.x > 0 && t.x < 49 && t.y > 0 && t.y < 49 && !this.isBuiltOver(t));
      routes.set(c.id, tiles);
      const missing = tiles.filter((t) => !this.hasRoad(t));
      const swamp = (list: RouteTile[]): number => list.filter((t) => t.swamp).length;
      const withRoad = RemotePlan.estimate(c.distance, c.capacity, miner, haulerBody, {
        ...plain,
        road: { plain: tiles.length - swamp(tiles), swamp: swamp(tiles) },
      });
      const left = RemotePlan.roadCapital(missing.length - swamp(missing), swamp(missing));
      const verdict = RemotePlan.road(without, withRoad, left);
      // The gates decide whether a road is started. Once building has
      // begun it is finished and kept for as long as the source is worked,
      // even if the return later drops: what was spent is not thrown away.
      const before = current.find((s) => s.id === c.id)?.road;
      const kept = !!(before?.kept || before?.build);
      const ok = verdict.keeps || kept;
      memory.road = { ok, with: Math.round(withRoad.ratio * 10) / 10, left, payback: verdict.payback && Math.round(verdict.payback) };
      if (kept) memory.road.kept = true;
      // Once the road is there the crew is sized for it: counted with
      // the road hauler's load, which is the smaller one, so that one
      // creep is not asked to carry more than it holds.
      if (ok && left === 0) {
        const paver = roadHaulerBody.length > 0 ? RemotePlan.estimate(c.distance, c.capacity, miner, roadHaulerBody, { ...plain, road: { plain: tiles.length - swamp(tiles), swamp: swamp(tiles) } }).haulers : 0;
        memory.haulers = Math.max(withRoad.haulers, paver);
        // One small hauler more where the road hauler alone is seen to
        // leave part of what is dug behind (RemotePlan.extraHauler).
        const lapTicks = (this.state.laps as Record<string, number> | undefined)?.[c.id];
        if (memory.haulers === 1 && paver === 1 && lapTicks !== undefined) {
          const extra = RemotePlan.extraHauler(withRoad.dug, roadHaulerBody.filter((p) => p === "carry").length * 50, lapTicks, Bodies.cost(haulerBody));
          // Kept for a while after the need is gone, like every hauler count.
          const size = extra > 0 ? extra : current.find((s) => s.id === c.id)?.hmax;
          if (size !== undefined && this.steady(`x:${c.id}`, extra > 0 ? 2 : 1) === 2) {
            memory.haulers = 2;
            memory.hmax = size;
          }
        }
      }
      return memory;
    });
    // Gate 2: one road is built at a time, quickest payback first.
    const order = RemotePlan.roadOrder(
      sources.filter((s) => s.road).map((s): RoadChoice => ({ id: s.id, keeps: s.road!.ok, payback: s.road!.payback, capital: s.road!.left })),
    );
    // A road already started is finished before another is begun.
    const begun = sources.find((s) => s.road?.kept && s.road.left > 0);
    building = this.stage >= 2 ? begun ?? sources.find((s) => s.id === order[0]?.id) : undefined;
    if (building?.road) {
      building.road.build = true;
      building.road.kept = true;
    }
    this.state.roadOrder = order.map((r) => r.id);
    for (const source of sources) {
      if (!current.some((s) => s.id === source.id)) {
        this.decide(`Started harvesting the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles from the drop-off point, with a miner and ${source.haulers} haulers`);
      }
    }
    for (const old of current) {
      if (sources.some((s) => s.id === old.id)) continue;
      const refusal = OutpostPlan.refusal(Intel.of(old.room), spawn?.owner.username ?? "", Game.time, true, [], undefined, keeperGate);
      this.decide(`Stopped harvesting the source at ${old.x},${old.y} in ${old.room}: ${refusal ?? "the colony no longer needs it or it no longer pays"}`);
      // Its wishes are taken back at once. (Seen live: a miner made for
      // a source 42 ticks after it had been handed to another colony.)
      for (const kind of ["rminer", "rhaul", "rroad"]) ColonyStore.withdraw(home, `${kind}:${old.id}`);
    }
    // Reserving: for each room with a worked source, the extra energy its
    // sources would give reserved, against the reserver, the bigger miner
    // and the extra haulers. Decided by the same return as the sources.
    reserve = {};
    // Spawn time no standing wish needs, remote crews included.
    const spawnCount = Math.max(1, view.spawns.length);
    const idle = Tuning.SPAWN_BUSY_MAX - SpawnReport.plannedWithoutRemotes(home, capacity, spawnCount) - SpawnReport.plannedRemotes(home, capacity, spawnCount);
    if (this.stage >= 2 && dropOff) {
      for (const room of new Set(sources.map((s) => s.room))) {
        const ctrl = Intel.of(room)?.ctrl;
        if (!ctrl) continue; // a room without a controller cannot be reserved
        const route = routeTo(room, ctrl.x, ctrl.y);
        const distance = route ? route.tiles.length : Math.ceil(WorldPos.range(dropOff, { x: ctrl.x, y: ctrl.y, roomName: room }) * Tuning.HAUL_DETOUR);
        const pairs = sources
          .filter((s) => s.room === room)
          .map((s) => {
            const setup = { ...plain, swamp: slowed(s), road: undefined };
            return {
              plain: RemotePlan.estimate(s.distance, SOURCE_ENERGY_NEUTRAL_CAPACITY, minerBody, haulerBody, setup),
              reserved: RemotePlan.estimate(s.distance, SOURCE_ENERGY_CAPACITY, bigMinerBody, haulerBody, setup),
            };
          });
        const need = ReservePlan.need(idle, before[room]?.ok === true);
        let verdict = ReservePlan.verdict(pairs, reserverBody, distance, need);
        // A reservation would shut out the player we share the room with.
        const partner = sources.find((s) => s.room === room && s.shared)?.shared;
        if (partner) verdict = { ...verdict, ok: false, why: `${partner} digs there too, and a reservation would shut them out` };
        // A decision to reserve stands for a while (ReservePlan.held).
        const since = before[room]?.ok ? before[room].at ?? Game.time : undefined;
        if (!verdict.ok && !verdict.why && ReservePlan.held(since, Game.time)) verdict = { ...verdict, ok: true };
        reserve[room] = { ok: verdict.ok, ratio: Math.round(verdict.ratio * 10) / 10, need: Math.round(need * 100) / 100, distance, cycle: Math.round(verdict.cycle), x: ctrl.x, y: ctrl.y };
        if (verdict.why) reserve[room].why = verdict.why;
        if (verdict.stand) reserve[room].stand = true;
        if (verdict.ok) reserve[room].at = since ?? Game.time;
        if (verdict.ok && !before[room]?.ok) {
          this.decide(`Decided to reserve ${room}: its sources would bring ${verdict.ratio.toFixed(1)} times the extra cost in extra energy`);
        }
      }
    }
    const nearBy: { [id: string]: number } = {};
    for (const c of candidates) if (c.pays) nearBy[c.id] = c.distance;
    this.colony.outposts = { wanted, sources, reserve, near: nearBy };
    const stands = OutpostsProcess.judged.get(home);
    if (stands) stands.plan = { building: building?.id, tiles: building ? routes.get(building.id) ?? [] : [] };
    }
    lap("chosen sources, roads, reserving");
    // A crew bound for a source beyond next door walks through the
    // rooms its route was measured through, there and back.
    for (const source of sources) {
      if (!source.via || source.via.length === 0) continue;
      const way = [home, ...source.via, source.room];
      for (let i = 0; i < way.length - 1; i++) {
        for (let j = i + 2; j < way.length; j++) {
          SafeRoute.pin(way[i], way[j], way[i + 1]);
          SafeRoute.pin(way[j], way[i], way[j - 1]);
        }
      }
    }

    // Wishes: a miner and its haulers per source, unless the home room
    // itself is under attack. The miner comes first: haulers without one
    // have nothing to carry.
    const calm = this.colony.threat < 2;
    const crewOf = (role: "remoteMiner" | "remoteHauler", id: string): number =>
      ColonyStore.byRole(home, role).filter((c) => c.memory.src === id).length;
    const unfinished = view.room
      .find(FIND_CONSTRUCTION_SITES)
      .filter((s) => s.structureType === STRUCTURE_EXTENSION)
      .map((s) => s.progressTotal - s.progress);
    const staffing = OutpostPlan.staffing(
      sources.map((s) => ({
        id: s.id,
        wanted: s.haulers,
        miners: crewOf("remoteMiner", s.id),
        haulers: crewOf("remoteHauler", s.id),
        minerCost: Bodies.cost(minerFor(s.room, s.capacity)),
        haulerCost: Bodies.cost(haulerBody),
        share:
          ((minerFor(s.room, s.capacity).length + s.haulers * haulerBody.length) * CREEP_SPAWN_TIME) /
          CREEP_LIFE_TIME /
          Math.max(1, view.spawns.length),
      })),
      unfinished.length > 0 ? Math.min(...unfinished) : undefined,
      Tuning.SPAWN_BUSY_MAX - SpawnReport.plannedWithoutRemotes(home, capacity, view.spawns.length),
    );
    this.texts().waiting = staffing
      .filter((s) => s.wait)
      .map((s) => {
        const source = sources.find((x) => x.id === s.id);
        return `No creeps are being ordered for the source at ${source?.x},${source?.y} in ${source?.room}: ${s.wait}.`;
      });
    const smallMinerBody = minerBody;
    // When the spawn cannot keep up with every crew, the source with
    // the better return is served first: a little priority by rank,
    // kept inside the step between two kinds of wish. Seen live: the
    // weakest source had its four haulers while a better one had none.
    // How long before its end each source's hauler is replaced: one
    // with less life than that is already being replaced.
    const haulLead: Record<string, number> = {};
    const ranked = [...sources].sort((a, b) => b.ratio - a.ratio).map((x) => x.id);
    const first = (id: string): number => (ranked.length > 1 ? Math.round(8 * (1 - ranked.indexOf(id) / (ranked.length - 1))) / 10 : 0);
    // A source being wound down for unused energy gets no new creeps.
    const glutNow = this.state.glutDrop as { n: number; t: number } | undefined;
    const winding = glutNow !== undefined && glutNow.t > 0 && Game.time - glutNow.t < Tuning.REMOTE_UNPAID_TICKS ? (this.state.wind as string | undefined) : undefined;
    if (!winding) delete this.state.wind;
    else {
      const w = sources.find((x) => x.id === winding);
      if (w) this.texts().waiting.push(`No creeps are being ordered for the source at ${w.x},${w.y} in ${w.room}: it is wound down while energy lies unused at home; its crew works on until it dies.`);
    }
    // Nor does a source whose room, or a room on the way to it, is
    // unsafe: the creeps would stand at home until it opens. (Seen
    // live: a miner and five haulers made for a source behind a room
    // Invaders held, 4,550 energy waiting at home.)
    const shut = (x: RemoteSourceMemory): boolean => Intel.unsafe(x.room) || (x.via ?? []).some((r) => Intel.unsafe(r));
    for (const x of sources) {
      if (shut(x) && x.id !== winding) this.texts().waiting.push(`No creeps are being ordered for the source at ${x.x},${x.y} in ${x.room}: the room or the way to it is unsafe; the crew it has waits at home.`);
    }
    for (const source of sources) {
      if (!calm || source.id === winding || shut(source) || staffing.find((s) => s.id === source.id)?.wait) {
        for (const kind of ["rminer", "rhaul", "rroad"]) ColonyStore.withdraw(home, `${kind}:${source.id}`);
        continue;
      }
      // A road that is being built, or stands, needs one hauler with a
      // WORK part to build and mend the part outside the home room.
      const paver = source.road?.ok && (source.road.build || source.road.left === 0) && roadHaulerBody.length > 0 ? 1 : 0;
      if (paver === 0) ColonyStore.withdraw(home, `rroad:${source.id}`);
      const where = `the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles away`;
      // The bigger miner as soon as the room is to be reserved, so it is
      // in place when the source starts holding more.
      const lair = lairRoom(source.room);
      const big = !lair && (reserve[source.room]?.ok || source.capacity > SOURCE_ENERGY_NEUTRAL_CAPACITY);
      const deep = !lair && rich(source.capacity);
      const minerBody = lair ? lairMinerBody : deep ? richBody : big ? bigMinerBody : smallMinerBody;
      ColonyStore.request(home, {
        key: `rminer:${source.id}`,
        role: "remoteMiner",
        kind: lair ? `lairMiner_${away}` : deep ? "lairMiner_0" : big ? "reservedMiner" : "remoteMiner",
        want: 1,
        // RULE: a source whose haulers are alive gets its miner before
        // builders, upgraders and reservers. (Seen live: a miner died
        // of age and its replacement came 316 and 124 ticks late,
        // behind a builder, an upgrader and two reservers, while the
        // source stood full and its haulers waited.)
        priority: (crewOf("remoteHauler", source.id) > 0 ? Tuning.SPAWN_PRIORITY_REMOTE_MINER_MISSING : Tuning.SPAWN_PRIORITY_REMOTE_MINER) + first(source.id),
        memory: { src: source.id, out: source.room },
        lead: Lifecycle.lead(minerBody, source.distance) + slowed(source) * (RemotePlan.pace(minerBody, false, "swamp") - RemotePlan.pace(minerBody, false)),
        by: this.label,
        reason: `digging ${where}`,
      });
      haulLead[source.id] = Math.max(Lifecycle.lead(haulerBody, source.distance), RemotePlan.haulerLead(source.distance, haulerBody, paved(source), source.swamp));
      // RULE: the same rank for the road hauler. On a paved source it is
      // often the only hauler there is, and at the usual rank its
      // successor stood behind builders and reservers. (Seen live: a
      // paved source's one hauler made its last trip with 215 ticks
      // left; the next was started after it had died, and the source
      // stood full for 400 ticks with 780 on the ground at a spawn only
      // 53% busy.)
      const roadLead = Math.max(Lifecycle.lead(roadHaulerBody, source.distance), RemotePlan.haulerLead(source.distance, roadHaulerBody, paved(source), source.swamp));
      const haulRank =
        (crewOf("remoteMiner", source.id) > 0 &&
        !ColonyStore.byRole(home, "remoteHauler").some((c) => c.memory.src === source.id && !c.memory.retired && Lifecycle.counts(c, c.memory.req?.startsWith("rroad:") ? roadLead : haulLead[source.id] ?? 0))
          ? Tuning.SPAWN_PRIORITY_REMOTE_HAULER_MISSING
          : Tuning.SPAWN_PRIORITY_REMOTE_HAULER) + first(source.id);
      ColonyStore.request(home, {
        key: `rhaul:${source.id}`,
        role: "remoteHauler",
        kind: "hauler",
        want: source.haulers - paver,
        max: source.hmax,
        // RULE: a source that is being dug and has no hauler left that
        // still counts gets its first one before builders and
        // reservers. (Seen live: three sources' haulers aged out one
        // after the other, their successors stood behind two builders
        // and two reservers, and three full containers plus 4,200 on
        // the ground waited: remote income 27 down to 20 a tick.)
        priority: haulRank,
        memory: { src: source.id, out: source.room },
        lead: haulLead[source.id],
        by: this.label,
        reason: `carrying home what is dug at ${where}`,
      });
      if (paver > 0) {
        ColonyStore.request(home, {
          key: `rroad:${source.id}`,
          role: "remoteHauler",
          kind: "roadHauler",
          want: 1,
          priority: haulRank,
          memory: { src: source.id, out: source.room },
          lead: roadLead,
          by: this.label,
          reason: `carrying home what is dug at ${where}, and building and mending the road on the way`,
        });
      }
    }

    // A container under each miner, and the next few tiles of the road
    // that is being built.
    for (const source of sources) this.placeContainer(source);
    if (building) this.placeRoad(building, routes.get(building.id) ?? []);

    lap("wishes and sites");
    const miners = ColonyStore.byRole(home, "remoteMiner");
    const haulers = ColonyStore.byRole(home, "remoteHauler");
    // The books: whatever a remote hauler carried last tick and no longer
    // carries, while it stands in the home room, was handed in.
    for (const creep of haulers) {
      const carried = creep.store.getUsedCapacity(RESOURCE_ENERGY);
      const handedIn = (creep.memory.had ?? 0) - carried;
      if (handedIn > 0 && creep.room.name === home && creep.memory.src) {
        SpawnLedger.delivered(ColonyStore.ledger(home), `remote:${creep.memory.src}`, handedIn);
        // The round trip as it really is, from one emptying at home to
        // the next (RemotePlan.lap).
        if (carried === 0) {
          const laps = ((this.state.laps as Record<string, number> | undefined) ??= {});
          if (creep.memory.lapAt !== undefined) {
            const lap = RemotePlan.lap(laps[creep.memory.src], Game.time - creep.memory.lapAt);
            if (lap !== undefined) laps[creep.memory.src] = lap;
          }
          creep.memory.lapAt = Game.time;
        }
      }
      creep.memory.had = carried;
    }
    // A source with more haulers than it should have lends one to a
    // source with fewer: an empty one at home, about to set out. Seen
    // live: five on one source, none on another with 2,000 on the ground,
    // after sources left and rejoined the plan.
    const carriers = haulers.filter((c) => !c.memory.retired);
    const on = (id: string): number => carriers.filter((c) => c.memory.src === id).length;
    // For "too many", a hauler near its end does not count: its
    // replacement is ordered while it still walks. Counting it made the
    // newly made replacement the surplus one. (Seen live: haulers taken
    // apart 29 ticks after they were made, and made again.)
    const fresh = (id: string): number => carriers.filter((c) => c.memory.src === id && Lifecycle.counts(c, haulLead[id] ?? 0)).length;
    const worked = sources.filter((x) => calm && !staffing.find((w) => w.id === x.id)?.wait);
    const short = worked.filter((x) => on(x.id) < x.haulers).sort((a, b) => on(a.id) - a.haulers - (on(b.id) - b.haulers))[0];
    if (short) {
      const spare = carriers.find((c) => {
        const from = worked.find((x) => x.id === c.memory.src);
        return c.memory.req?.startsWith("rhaul:") === true && from !== undefined && from.id !== short.id && fresh(from.id) > from.haulers && !c.spawning && c.room.name === home && c.store.getUsedCapacity() === 0;
      });
      if (spare) {
        this.decide(`Moved hauler ${spare.name} to the source at ${short.x},${short.y} in ${short.room}, which had ${on(short.id)} of ${short.haulers} haulers`);
        spare.memory.src = short.id;
        spare.memory.out = short.room;
        spare.memory.req = `rhaul:${short.id}`;
        delete spare.memory.task;
      }
    }
    // More crew than any source asks for (left from sources that are
    // gone): with nowhere to lend it, the oldest spare one is taken
    // apart. One extra hauler is left alone: that is a replacement
    // arriving before the old one stops.
    if (!short) {
      const over = worked.find((x) => fresh(x.id) > x.haulers + 1);
      const extra = over
        ? carriers
            .filter((c) => c.memory.src === over.id && c.memory.req?.startsWith("rhaul:") && !c.spawning && c.room.name === home && c.store.getUsedCapacity() === 0)
            .sort((a, b) => (a.ticksToLive ?? 1500) - (b.ticksToLive ?? 1500))[0]
        : undefined;
      if (extra && over) {
        extra.memory.retired = true;
        delete extra.memory.task;
        this.decide(`${extra.name} is surplus: the source at ${over.x},${over.y} in ${over.room} has ${on(over.id)} haulers for ${over.haulers} wanted`);
      }
    }
    for (const x of worked) {
      const young = miners.filter((c) => c.memory.src === x.id && !c.memory.retired && !c.spawning && (c.ticksToLive ?? 0) > Tuning.REMOTE_SPARE_MINER_LIFE);
      if (young.length > 1) {
        // RULE: the one kept is the one with the most useful life at
        // the source: its ticks left, less the walk for one that is
        // not there yet. (Seen live: the miner digging at the source
        // was sent home to be taken apart for one 100 tiles away with
        // 40 ticks more, and the source stood idle meanwhile.)
        const spare = young.sort((a, b) => OutpostsProcess.usefulLife(a, x) - OutpostsProcess.usefulLife(b, x))[0];
        spare.memory.retired = true;
        delete spare.memory.task;
        this.decide(`${spare.name} is surplus: the source at ${x.x},${x.y} in ${x.room} has ${young.length} miners with a long life left`);
      }
    }
    lap("crew counts and lending");
    for (const creep of haulers) this.pave(creep);
    lap("paving");
    for (const creep of [...miners, ...haulers]) this.direct(creep, view, sources, boxed);
    lap("directing creeps");

    this.state.wanted = wanted;
    this.state.own = view.sources.length;
    this.texts().verdicts = verdicts;
    // Earlier versions kept these sentences in Memory.
    delete this.state.verdicts;
    delete this.state.waiting;
    this.state.miners = miners.length;
    this.state.haulers = haulers.length;
    this.state.boxed = boxed;
  }

  // RULE: a source's hauler count rises at once and falls only after
  // the lower figure has stood for REMOTE_HAULERS_LOWER_TICKS. Whatever
  // makes it dip for a while (a reservation that lapses, a road tile
  // that decays, another player's creep at the source) would otherwise
  // have a hauler taken apart and made again. (Seen live twice: 5, 3, 5
  // and 4, 2, 3 on one source within 1,500 ticks, a hauler scrapped
  // each time.)
  private steady(id: string, now: number): number {
    const all = ((this.state.haulHold as Record<string, { n: number; t?: number }> | undefined) ?? {});
    this.state.haulHold = all;
    const held = all[id];
    if (!held || now >= held.n) {
      all[id] = { n: now };
      return now;
    }
    held.t ??= Game.time;
    if (Game.time - held.t < Tuning.REMOTE_HAULERS_LOWER_TICKS) return held.n;
    all[id] = { n: now };
    return now;
  }

  // A creep whose source is gone for now comes home and waits there.
  private waitHome(creep: Creep, view: RoomView): void {
    if (creep.pos.roomName === this.roomName) return;
    if (creep.memory.task?.t === "travel" && creep.memory.task.room === this.roomName) return;
    const hub = view.hub ?? view.spawns[0]?.pos;
    creep.memory.task = { t: "travel", id: "", room: this.roomName, x: hub?.x, y: hub?.y, by: this.label, why: "its source was given up" };
  }

  // Ticks a miner still has for digging at its source: what is left
  // of its life, less the walk there if it is not in the room yet.
  static usefulLife(creep: { ticksToLive?: number; pos: { roomName: string }; body: Array<{ type: string }> }, source: { room: string; distance: number }): number {
    const left = creep.ticksToLive ?? CREEP_LIFE_TIME;
    if (creep.pos.roomName === source.room) return left;
    return left - RemotePlan.walk(source.distance, creep.body.map((b) => b.type) as BodyPartConstant[], false);
  }

  // A creep whose source this colony no longer works.
  private handOver(creep: Creep, role: "remoteMiner" | "remoteHauler"): boolean {
    const home = this.roomName;
    // RULE: when another colony of ours works its source now, the
    // creep goes over to that colony with the source. (Seen live: a
    // source was handed to a nearer colony, which made a whole new
    // crew, while the old crew of four haulers and a miner stood idle
    // at home with 800 to 900 ticks left.)
    const sister = Object.keys(Memory.colonies ?? {}).find(
      (name) => name !== home && Game.rooms[name]?.controller?.my && Object.values(Game.spawns).some((sp) => sp.pos.roomName === name) && Memory.colonies![name].outposts?.sources.some((s) => s.id === creep.memory.src),
    );
    if (sister) {
      const theirs = Memory.colonies![sister].outposts!.sources.find((s) => s.id === creep.memory.src)!;
      // Too old to do a trip's work there: it stays, and this colony's
      // own rules place it or take it apart at the spawn here.
      const body = creep.body.map((b) => b.type) as BodyPartConstant[];
      const need = role === "remoteMiner" ? RemotePlan.walk(theirs.distance, body, false) + Tuning.REMOTE_SPARE_MINER_LIFE : Lifecycle.lead(body, theirs.distance);
      if ((creep.ticksToLive ?? CREEP_LIFE_TIME) <= need) return false;
      creep.memory.colony = sister;
      creep.memory.out = theirs.room;
      creep.memory.req = `${role === "remoteMiner" ? "rminer" : "rhaul"}:${theirs.id}`;
      delete creep.memory.task;
      delete creep.memory.idle;
      this.decide(`${creep.name} goes over to our colony ${sister}, which works its source at ${theirs.x},${theirs.y} in ${theirs.room} now`);
      return true;
    }
    return false;
  }

  // Give one remote miner or hauler its next task.
  private direct(creep: Creep, view: RoomView, sources: RemoteSourceMemory[], boxed: boolean): void {
    if (creep.spawning) return;
    const home = this.roomName;
    const role = creep.memory.role as "remoteMiner" | "remoteHauler";
    let source = sources.find((s) => s.id === creep.memory.src);
    // Surplus crew: too old for another trip, or its source was given up
    // and no other source lacks one like it. It brings home what it
    // holds and is taken apart at the spawn, which gives back the
    // energy its remaining life is worth; idle at home it gave nothing.
    if (creep.memory.retired) {
      const spawn = view.spawns[0];
      if (creep.pos.roomName !== home) {
        if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
          const hub = view.hub ?? spawn?.pos;
          creep.memory.task = { t: "travel", id: "", room: home, x: hub?.x, y: hub?.y, by: this.label, why: "surplus: going home to be taken apart" };
        }
        return;
      }
      if (creep.memory.task) return;
      if (creep.store.getUsedCapacity() > 0) {
        if (role === "remoteHauler") WorkerDuties.assign(creep, view, boxed ? OutpostsProcess.BOXED : OutpostsProcess.UNBOXED, { by: this.label, allowHarvest: false });
        else creep.drop(RESOURCE_ENERGY);
        return;
      }
      if (!spawn) return;
      if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
      else if (spawn.recycleCreep?.(creep) === OK) this.decide(`Took ${creep.name} apart at the spawn (surplus, ${creep.ticksToLive} ticks left)`);
      return;
    }
    if (!source && creep.memory.src && this.handOver(creep, role)) return;
    if (!source && sources.length > 0) {
      // Its source was given up. It goes to a source that lacks one like
      // it; if none does, it is surplus.
      // A creep near its end, whose replacement is on order, does not
      // fill a place: the creep without a source takes it, and the
      // spawn makes one creep fewer.
      const lead = (s: RemoteSourceMemory): number => (role === "remoteMiner" ? Tuning.REMOTE_SPARE_MINER_LIFE : Lifecycle.lead(creep.body.map((b) => b.type), s.distance));
      const count = (s: RemoteSourceMemory): number =>
        ColonyStore.byRole(home, role).filter((c) => c.memory.src === s.id && !c.memory.retired && Lifecycle.counts(c, lead(s))).length;
      const short = sources.filter((s) => count(s) < (role === "remoteMiner" ? 1 : s.haulers)).sort((a, b) => count(a) - count(b))[0];
      if (!short) {
        // A room closed for an Invader drops out of the plan too and is
        // back within a few hundred ticks: only a creep that has had no
        // source for a long time is surplus.
        creep.memory.idle ??= Game.time;
        if (Game.time - creep.memory.idle < Tuning.REMOTE_SURPLUS_TICKS) {
          // What it carries is handed in while it waits.
          if (creep.pos.roomName === home && !creep.memory.task && role === "remoteHauler" && creep.store.getUsedCapacity() > 0) {
            WorkerDuties.assign(creep, view, boxed ? OutpostsProcess.BOXED : OutpostsProcess.UNBOXED, { by: this.label, allowHarvest: false });
            return;
          }
          return this.waitHome(creep, view);
        }
        creep.memory.retired = true;
        delete creep.memory.task;
        this.decide(`${creep.name} has had no source for ${Tuning.REMOTE_SURPLUS_TICKS} ticks and no source lacks a ${role === "remoteMiner" ? "miner" : "hauler"}: surplus`);
        return;
      }
      delete creep.memory.idle;
      source = short;
      creep.memory.src = source.id;
      creep.memory.out = source.room;
      creep.memory.req = `${role === "remoteMiner" ? "rminer" : "rhaul"}:${source.id}`;
      // It drops what it was doing at the old source. A miner that kept
      // its digging task stayed there, was counted as this source's
      // miner, and no other was made until it died of age (seen live:
      // a source with a full crew of haulers and no miner for 960 ticks).
      delete creep.memory.task;
    } else if (!source) {
      // No remote source is worked at the moment.
      creep.memory.idle ??= Game.time;
      if (Game.time - creep.memory.idle >= Tuning.REMOTE_SURPLUS_TICKS) {
        creep.memory.retired = true;
        delete creep.memory.task;
        return;
      }
    } else {
      delete creep.memory.idle;
    }
    // Danger at the source, or in a room on the way to it.
    const unsafe = !source || Intel.unsafe(source.room) || (source.via ?? []).some((r) => Intel.unsafe(r));
    const here = creep.pos.roomName;
    const energy = creep.store[RESOURCE_ENERGY];
    const task = (t: TaskMemory): void => {
      creep.memory.task = { ...t, by: this.label };
    };
    const goHome = (why: string): void => {
      const hub = view.hub ?? view.spawns[0]?.pos;
      task({ t: "travel", id: "", room: home, x: hub?.x, y: hub?.y, why });
    };
    const goOut = (s: RemoteSourceMemory): void => {
      task({ t: "travel", id: "", room: s.room, x: s.x, y: s.y, why: `going to the source in ${s.room}` });
    };

    // At a shared source a tenth of what the miner digs is owed to the
    // other player.
    const owed = (this.state.owed as Record<string, number> | undefined) ?? {};
    if (role === "remoteMiner" && source?.shared && here === source.room && creep.memory.task?.t === "mine") {
      const works = creep.body.filter((p) => p.type === WORK).length;
      owed[source.id] = Math.min(Tuning.GIFT_OWED_MAX, (owed[source.id] ?? 0) + works * 2 * Tuning.GIFT_SHARE);
      this.state.owed = owed;
    }

    // Danger overrides whatever it was doing out there.
    const homeward = creep.memory.task?.t === "travel" && creep.memory.task.room === home;
    const loaded = role === "remoteHauler" && energy > 0;
    if (unsafe && (here !== home || (homeward && creep.memory.fled === true))) {
      // Invader creeps never leave their room and are dead within a
      // creep's walk home. So from them the crew only steps out: in the
      // first safe room, a few tiles from its edge, it stops and waits.
      // (A miner that walked 91 tiles home and back kept its source
      // undug for 600 ticks after an Invader that lived 93.) From a
      // player's creeps, which follow, it goes all the way home; so does
      // a hauler with a load.
      // (A closed room's sources are taken off the list, so the crew may
      // have no source now: the room it was sent to is what counts then.)
      const out = creep.memory.out;
      const shut = (source ? [source.room, ...(source.via ?? [])] : out ? [out] : []).filter((r) => Intel.unsafe(r));
      const npcOnly = shut.length > 0 && shut.every((r) => Intel.of(r)?.dnpc === true);
      const edge = Tuning.REMOTE_WAIT_FROM_EDGE;
      const inside = creep.pos.x >= edge && creep.pos.x <= 49 - edge && creep.pos.y >= edge && creep.pos.y <= 49 - edge;
      creep.memory.fled = true;
      if (npcOnly && !loaded && !Intel.unsafe(here) && inside) {
        if (homeward) delete creep.memory.task;
        return;
      }
      if (!homeward) goHome(source ? `armed enemies were seen in ${source.room}` : "its source was given up");
      // (At home it walks on to the spawn and waits there.)
      if (here !== home) return;
    }
    // The danger is over: a creep still walking home from it turns round.
    if (creep.memory.fled && !unsafe) {
      delete creep.memory.fled;
      if (source && homeward && !loaded && here !== home) delete creep.memory.task;
    }
    // Beside a keeper's lair: stand clear before the keeper appears and
    // while it lives. A loaded hauler takes what it has home instead.
    if (source && here === source.room) {
      const threats = KeeperWatch.threats(creep, source);
      if (threats) {
        if (role === "remoteHauler" && energy > 0) {
          if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) goHome("carrying energy home while the keeper is about");
          return;
        }
        const edge = creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49;
        const step = KeeperWatch.stepAway(creep, threats);
        // On the room's edge it first walks in, unless that is into reach.
        if (step || !edge) {
          delete creep.memory.task;
          if (step) creep.move(step);
          // Far off: come up to just outside its reach, to be at work
          // soon after the keeper is dead.
          else if (KeeperWatch.range(creep.pos, source) > Tuning.KEEPER_CLEAR_RANGE + 1) {
            Mover.go(creep, new RoomPosition(source.x, source.y, source.room), Tuning.KEEPER_CLEAR_RANGE + 1, { maxRooms: 1 });
          }
          return;
        }
      }
    }
    // A miner at its source looks after the container under it: when its
    // one CARRY is full it builds the container, or mends it, and then
    // goes back to digging.
    let box: StructureContainer | undefined;
    let boxSite: ConstructionSite | undefined;
    if (source && here === source.room) {
      const remote = RoomView.of(creep.room);
      const beside = (p: RoomPosition): boolean => Matcher.range(p, { x: source!.x, y: source!.y }) <= 1;
      box = remote.structures.find((s): s is StructureContainer => s.structureType === STRUCTURE_CONTAINER && beside(s.pos));
      boxSite = box ? undefined : remote.sites.find((s) => s.structureType === STRUCTURE_CONTAINER && beside(s.pos));
      const dug = role === "remoteMiner" ? (Game.getObjectById(source.id as Id<Source>) as Source | null) : null;
      if (role === "remoteMiner" && creep.store.getCapacity() > 0 && creep.memory.task?.t === "mine" && dug?.energy === 0) {
        // The source is dug out and the miner has nothing to do until it
        // refills. That time goes into the container: building it, or
        // mending it, with what the miner holds or, when it holds nothing,
        // with energy lying at its feet.
        const worn = box ? box.hitsMax - box.hits : 0;
        const load = creep.store.getCapacity();
        if (energy > 0 && boxSite) {
          task({ t: "build", id: boxSite.id, why: `the source in ${source.room} is dug out, so building the container it stands on` });
        } else if (energy > 0 && box && worn > 0) {
          task({ t: "repair", id: box.id, why: `the source in ${source.room} is dug out, so mending the container under it` });
        } else if (energy === 0 && boxSite) {
          const pile = remote.dropped.find((p) => Matcher.range(p.pos, creep.pos) <= 1 && p.amount >= load);
          if (pile) task({ t: "pickup", id: pile.id, why: `the source in ${source.room} is dug out, so taking energy from the ground to build the container` });
        } else if (energy === 0 && box && worn >= load * REPAIR_POWER && box.store[RESOURCE_ENERGY] >= load) {
          task({ t: "withdraw", id: box.id, why: `the source in ${source.room} is dug out, so taking energy from the container to mend it` });
        }
      } else if (role === "remoteMiner" && creep.store.getCapacity() > 0 && creep.store.getFreeCapacity() === 0 && creep.memory.task?.t === "mine") {
        // While the source still has energy, building takes only part of
        // what is dug, so that haulers still have energy to bring home
        // while the container goes up.
        if (boxSite) {
          if (Game.time >= (creep.memory.rest ?? 0)) {
            creep.memory.rest = Game.time + Tuning.REMOTE_CONTAINER_BUILD_EVERY;
            task({ t: "build", id: boxSite.id, why: `building the container it will stand on in ${source.room}` });
          }
        } else if (box && box.hits < box.hitsMax * Tuning.REMOTE_CONTAINER_REPAIR_BELOW) {
          task({ t: "repair", id: box.id, why: `mending the container under it in ${source.room}` });
        }
      }
    }
    if (creep.memory.task) return;

    if (role === "remoteMiner") {
      if (!source || unsafe) return; // waits at home
      if (here !== source.room) goOut(source);
      else {
        const spot = box?.pos ?? boxSite?.pos;
        task({
          t: "mine",
          id: source.id,
          x: spot?.x,
          y: spot?.y,
          why: `digging in ${source.room}; what it digs goes into the container under it, or falls for haulers to collect`,
        });
      }
      return;
    }

    // Haulers.
    if (here === home) {
      if (energy > 0) {
        WorkerDuties.assign(creep, view, boxed ? OutpostsProcess.BOXED : OutpostsProcess.UNBOXED, { by: this.label, allowHarvest: false });
      } else if (source && !unsafe) {
        // Too old for another round trip: it stays home. Its successor
        // was ordered early enough to take over.
        const body = creep.body.map((p) => p.type);
        if (RemotePlan.canFetch(creep.ticksToLive, source.distance, body, paved(source), source.swamp)) goOut(source);
        else if (!creep.memory.retired) {
          creep.memory.retired = true;
          this.decide(`${creep.name} has ${creep.ticksToLive} ticks left, too few for another trip to ${source.room}, so it stays home instead of dying loaded on the way`);
        }
      }
      return;
    }
    if (!source) return;
    // Away from home with just enough life left for the loaded walk
    // back: it turns for home now, with whatever it carries, instead of
    // waiting for a fuller load and dying with it on the way. The walk
    // is counted without roads unless the whole way is paved, and with
    // a margin, because the real way is longer than the tile count.
    const parts = creep.body.map((p) => p.type);
    const back = RemotePlan.walk(source.distance, parts, true, paved(source), source.swamp);
    const lastCall = Math.ceil(back * (1 + Tuning.REMOTE_RETURN_MARGIN)) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
    const late = (creep.ticksToLive ?? Infinity) <= lastCall;
    // One that arrives empty this late still takes what lies ready.
    if (late && (energy > 0 || here !== source.room)) {
      if (!creep.memory.retired) {
        creep.memory.retired = true;
        this.decide(`${creep.name} has ${creep.ticksToLive} ticks left, about what the loaded walk home from ${source.room} takes, so it turns for home now with ${energy} energy instead of dying loaded on the way`);
      }
      goHome("too old to wait for more, carrying what it has home");
      return;
    }
    if (here !== source.room) {
      if (energy > 0) goHome("carrying energy home");
      else goOut(source);
      return;
    }
    const free = creep.store.getFreeCapacity();
    // Waiting beside the source with part of a load: after a while it
    // carries home what it has. Energy held in a waiting creep is no
    // use to anyone.
    if (energy > 0 && free > 0) {
      creep.memory.waited = (creep.memory.waited ?? 0) + 1;
      if (creep.memory.waited > Tuning.REMOTE_WAIT_MAX_TICKS) {
        delete creep.memory.waited;
        goHome(`carrying a part load home after waiting ${Tuning.REMOTE_WAIT_MAX_TICKS} ticks in ${source.room}`);
        return;
      }
    } else delete creep.memory.waited;
    const remote = RoomView.of(creep.room);
    const at = { x: source.x, y: source.y };
    // The gift: handed to one of the other player's creeps near the
    // source that can carry it. If none can, it stays owed.
    const due = source.shared ? Math.floor(owed[source.id] ?? 0) : 0;
    if (due >= Tuning.GIFT_MIN && energy > 0 && !Conduct.isHostile(source.shared!)) {
      const taker = remote.hostiles
        .filter((h) => h.owner.username === source!.shared && h.store.getFreeCapacity(RESOURCE_ENERGY) > 0 && Matcher.range(h.pos, at) <= Tuning.TRAVEL_ARRIVE_RANGE)
        .sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
      if (taker) {
        const amount = Math.min(due, energy, taker.store.getFreeCapacity(RESOURCE_ENERGY));
        if (creep.pos.getRangeTo(taker) > 1) {
          Mover.go(creep, taker, 1);
          return;
        }
        if (creep.transfer(taker, RESOURCE_ENERGY, amount) === OK) {
          owed[source.id] = (owed[source.id] ?? 0) - amount;
          this.state.owed = owed;
          this.state.gifted = ((this.state.gifted as number | undefined) ?? 0) + amount;
          this.decide(`Gave ${amount} energy to ${source.shared}'s ${taker.name} in ${source.room}: a tenth of what is dug at the source we share`);
          return;
        }
      }
    }
    const pile =
      free > 0
        ? remote.dropped
            .filter((p) => Matcher.range(p.pos, at) <= Tuning.TRAVEL_ARRIVE_RANGE && p.amount - remote.reserved(p.id) >= Tuning.MIN_PICKUP)
            .sort((a, b) => b.amount - a.amount)[0]
        : undefined;
    const inBox = box && free > 0 ? box.store[RESOURCE_ENERGY] - remote.reserved(box.id) : 0;
    if (pile) {
      remote.claim(pile.id, free);
      task({ t: "pickup", id: pile.id, why: `collecting what the miner dug in ${source.room}` });
    } else if (box && inBox >= Tuning.MIN_PICKUP) {
      remote.claim(box.id, free);
      task({ t: "withdraw", id: box.id, why: `collecting from the miner's container in ${source.room}` });
    } else if (late || free === 0 || energy >= creep.store.getCapacity() * Tuning.REMOTE_HAULER_LEAVE_AT) {
      goHome(late ? "too old to wait, going home" : "carrying energy home");
    } else if (Matcher.range(creep.pos, at) > Tuning.TRAVEL_ARRIVE_RANGE) {
      goOut(source);
    }
    // Otherwise it waits beside the source for the pile to grow.
  }

  // Whether a route tile already has a road. A room we cannot see counts
  // as having none.
  private hasRoad(tile: RouteTile): boolean {
    const room = Game.rooms[tile.roomName];
    if (!room) return false;
    return RoomView.of(room).structures.some((s) => s.structureType === STRUCTURE_ROAD && s.pos.x === tile.x && s.pos.y === tile.y);
  }

  // Whether a route tile holds a structure a road cannot share it with.
  private isBuiltOver(tile: RouteTile): boolean {
    const room = Game.rooms[tile.roomName];
    if (!room) return false;
    return RoomView.of(room).structures.some(
      (s) =>
        s.pos.x === tile.x &&
        s.pos.y === tile.y &&
        s.structureType !== STRUCTURE_ROAD &&
        s.structureType !== STRUCTURE_CONTAINER &&
        s.structureType !== STRUCTURE_RAMPART,
    );
  }

  // The miner builds its container where it stands, so place the site
  // under a miner that has reached its source.
  private placeContainer(source: RemoteSourceMemory): void {
    const room = Game.rooms[source.room];
    if (!room) return;
    const remote = RoomView.of(room);
    const beside = (p: RoomPosition): boolean => Matcher.range(p, { x: source.x, y: source.y }) <= 1;
    const have = [...remote.structures, ...remote.sites].some((s) => s.structureType === STRUCTURE_CONTAINER && beside(s.pos));
    if (have) return;
    const miner = ColonyStore.byRole(this.roomName, "remoteMiner").find(
      (c) => c.memory.src === source.id && c.pos.roomName === source.room && beside(c.pos) && c.store.getCapacity() > 0,
    );
    if (miner && room.createConstructionSite(miner.pos.x, miner.pos.y, STRUCTURE_CONTAINER) === OK) {
      this.decide(`Placed a container site under the miner at ${miner.pos.x},${miner.pos.y} in ${source.room}; the miner builds and mends it`);
    }
  }

  // Lay the next tiles of one road, a few sites at a time and only in
  // rooms we can see: its swamp tiles first, then the rest, each from the
  // drop-off point outward.
  private placeRoad(source: RemoteSourceMemory, tiles: RouteTile[]): void {
    const onRoute = new Set(tiles.map((t) => `${t.roomName}:${t.x},${t.y}`));
    const rooms = [...new Set(tiles.map((t) => t.roomName))].map((name) => Game.rooms[name]).filter((r): r is Room => !!r);
    const sites = rooms.flatMap((r) => RoomView.of(r).sites.filter((s) => s.structureType === STRUCTURE_ROAD));
    let open = Tuning.ROAD_SITES_MAX - sites.filter((s) => onRoute.has(`${s.pos.roomName}:${s.pos.x},${s.pos.y}`)).length;
    let placed = 0;
    for (const tile of RemotePlan.tileOrder(tiles)) {
      if (open <= 0) break;
      const room = Game.rooms[tile.roomName];
      if (!room || this.hasRoad(tile)) continue;
      if (sites.some((s) => s.pos.roomName === tile.roomName && s.pos.x === tile.x && s.pos.y === tile.y)) continue;
      if (room.createConstructionSite(tile.x, tile.y, STRUCTURE_ROAD) === OK) {
        open--;
        placed++;
      }
    }
    if (placed > 0) {
      this.decide(`Placed ${placed} road sites toward the source at ${source.x},${source.y} in ${source.room}; ${source.road?.left ?? "?"} energy of road is still to build`);
    }
  }

  // A hauler with a WORK part mends the road under its feet as it walks.
  // When it comes past a road site outside the home room with a load, it
  // stops and puts the load into the site: nobody else builds out there.
  // In the home room it only helps in passing; builders do the rest.
  private pave(creep: Creep): void {
    const works = creep.body.filter((p) => p.type === WORK).length;
    if (works === 0 || creep.spawning || creep.store[RESOURCE_ENERGY] === 0) return;
    const view = RoomView.of(creep.room);
    const away = creep.room.name !== this.roomName;
    // Away from home it walks to a road site, since its own way home may
    // not pass one: the site closest to done first, so tiles get finished
    // one after another and none is left half built, then the nearest.
    // At home it only builds what is within reach.
    const site = RemotePlan.nextSite(
      // Away, only sites near where it walks: those are on its own
      // route. Another colony's road through the same room is built by
      // that colony's hauler. And not with little life left: it would
      // die loaded out there. (Seen live: three such haulers brought
      // home nothing, built a sister colony's road 20 tiles off their
      // way, and died with 350 aboard.)
      view.sites.filter((s) => s.structureType === STRUCTURE_ROAD && Matcher.range(s.pos, creep.pos) <= (away ? Tuning.REMOTE_PAVE_RANGE : 3)),
      creep.pos,
    );
    if (site && away && (creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.REMOTE_PAVE_LIFE_LEAST) return;
    if (site) {
      if (creep.room.name === this.roomName) creep.build(site);
      else if (creep.memory.task?.t !== "build") {
        creep.memory.task = { t: "build", id: site.id, by: this.label, why: `building the road toward its source in ${creep.room.name}` };
      }
      return;
    }
    const worn = view.structures.find(
      (s) => s.structureType === STRUCTURE_ROAD && s.pos.x === creep.pos.x && s.pos.y === creep.pos.y && s.hitsMax - s.hits >= works * REPAIR_POWER,
    );
    if (worn) creep.repair(worn);
  }

  override status(): string {
    const sources = this.colony.outposts?.sources ?? [];
    if ((this.state.wanted ?? 0) === 0) return "not needed";
    return `${sources.length} of ${this.state.wanted} remote sources, ${this.state.miners ?? 0} miners, ${this.state.haulers ?? 0} haulers`;
  }


  // The sentences explain() shows are written afresh on every run, so
  // they are kept outside Memory: there they were some 3,000 characters
  // for each colony, read and written back by the game every tick.
  private static kept = new Map<string, { verdicts: string[]; waiting: string[] }>();
  private texts(): { verdicts: string[]; waiting: string[] } {
    let texts = OutpostsProcess.kept.get(this.roomName);
    if (!texts) {
      texts = { verdicts: [], waiting: [] };
      OutpostsProcess.kept.set(this.roomName, texts);
    }
    return texts;
  }

  explain(): string[] {
    const sources = this.colony.outposts?.sources ?? [];
    const wanted = (this.state.wanted as number | undefined) ?? 0;
    const targets = Tuning.INCOME_TARGET_SOURCES;
    const target = targets[Math.min(this.stage, targets.length - 1)];
    const lines = [
      `In stage ${this.stage} a colony aims for the income of ${target} full sources. This room has ${this.state.own ?? "?"}, and a remote source counts as ${Tuning.REMOTE_SOURCE_WORTH}, so it looks for ${wanted} remote sources (at most ${Tuning.OUTPOST_SOURCES_MAX}).`,
    ];
    if (this.state.wantedWhy) lines.push(this.state.wantedWhy as string);
    if (wanted === 0) return lines;
    const order = (this.state.roadOrder as string[] | undefined) ?? [];
    for (const s of sources) {
      lines.push(`Working ${s.room}, source at ${s.x},${s.y}: ${s.distance} tiles from the drop-off point${s.swamp ? ` (${s.swamp} swamp with no road)` : ""}, 1 miner and ${s.haulers} haulers. Return with a container and no road: ${s.ratio.toFixed(1)} times its cost and upkeep.`);
      if (Intel.unsafe(s.room) && Intel.of(s.room)?.dnpc) lines.push(`      Closed for an Invader until tick ${Intel.of(s.room)?.danger}: it keeps its place, its crew waits next door and no new crew is ordered meanwhile.`);
      const road = s.road;
      if (!road) lines.push("  Road: no route found, so none is planned.");
      else if (!road.ok) lines.push(`  Road: not wanted. With a road and its upkeep the return would drop to ${road.with.toFixed(1)}.`);
      else if (road.kept && road.with < s.ratio) {
        lines.push(
          `  Road: kept because it was started. With it the return is ${road.with.toFixed(1)}, lower than without, but a started road is finished and mended while the source is worked. ` +
            (road.left === 0 ? "It is built." : `${road.left} energy still to build${road.build ? ", being built now" : ""}.`),
        );
      } else if (road.left === 0) {
        lines.push(`  Road: built. Return with it ${road.with.toFixed(1)}; the crew is sized for the faster trip.`);
        const lapTicks = (this.state.laps as Record<string, number> | undefined)?.[s.id];
        if (lapTicks !== undefined) lines.push(`  A round trip is measured at ${lapTicks} ticks.${s.hmax ? ` The road hauler leaves part of what is dug behind, so one small hauler of ${s.hmax} energy is added.` : ""}`);
      }
      else {
        const place = order.indexOf(s.id) + 1;
        lines.push(
          `  Road: wanted. Return with it ${road.with.toFixed(1)}, not lower than without. ${road.left} energy still to build, ` +
            (road.payback !== undefined ? `repaid by its gain in about ${road.payback} ticks` : "with no energy gain to repay it, only steadier deliveries") +
            `. ${
              road.build
                ? "Being built now"
                : road.kept
                  ? "Started, and continued after the road being built now"
                  : !RemotePlan.paysBack(road.payback)
                    ? `Waiting: a road is only started when it is repaid within ${Tuning.ROAD_PAYBACK_MAX_TICKS} ticks. This is worked out again as the room grows`
                    : this.stage < 2
                      ? "Roads are built from stage 2"
                      : `Number ${place} in the building order`
            }.`,
        );
      }
    }
    if (sources.length === 0) lines.push("No remote source is in use yet.");
    lines.push(`Has ${this.state.miners ?? 0} remote miners and ${this.state.haulers ?? 0} remote haulers. A source is only used when, with a container under its miner and no road, it should bring home at least ${Tuning.REMOTE_MIN_RETURN} times the cost of its miner and haulers plus the container's upkeep. Building costs are not part of the return; a road's building cost decides whether it is repaid soon enough to start, and which road is built first.`);
    const hub = this.colony.hub;
    lines.push(
      this.state.boxed
        ? "Haulers hand everything in at the drop-off point (storage, or the container beside where storage will stand)."
        : `The drop-off container${hub ? ` at ${hub.x},${hub.y}` : ""} is not built yet, so haulers top up the spawn and extensions first and put the rest on the ground there. Energy on the ground decays, and that loss is counted.`,
    );
    lines.push("While a room is unsafe its miner and haulers leave it: for Invader creeps they wait just inside the next safe room and go back the moment it is clear; for a player's creeps, and with a load, they come home.");
    lines.push(`A source another player digs at too is shared, not given up: only our part of its energy is counted, the room is not reserved, and ${Tuning.GIFT_SHARE * 100}% of what we dig there is handed to their creeps. Given so far: ${this.state.gifted ?? 0}.`);
    lines.push("What it found in the neighbouring rooms:");
    for (const verdict of this.texts().verdicts) lines.push(`  ${verdict}`);
    lines.push(
      this.state.scarce === "time"
        ? "Spawn time is the scarcer thing now, so sources are ranked by net energy per tick of spawn time."
        : "Energy is the scarcer thing now, so sources are ranked by energy brought home per energy spent on their crew.",
    );
    lines.push("Sources are crewed one at a time, best first, and a source short of creeps waits while an extension could be finished for less than its missing creeps cost.");
    for (const line of this.texts().waiting) lines.push(line);
    if (this.colony.threat >= 2) lines.push("The home room is under attack, so no new remote creeps are ordered.");
    return lines;
  }
}
