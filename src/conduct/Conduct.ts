import { Tuning } from "../config/Tuning";
import { Logger } from "../kernel/Logger";
import { ActKind, Rules, Stance } from "./Rules";

// Keeps the bot's record of every other player and answers the one
// question the rest of the bot may ask: "may I attack this owner's creep
// in this room?" Nothing else decides who is hostile. The rules themselves
// are in Rules.ts.
export class Conduct {
  private static players(): { [name: string]: PlayerMemory } {
    if (!Memory.players) Memory.players = {};
    return Memory.players;
  }

  private static entry(player: string): PlayerMemory {
    const players = Conduct.players();
    const record = players[player] ?? (players[player] = { weight: 0, at: Game.time, acts: [] });
    // A record written by the first version of the rules.
    if (record.weight === undefined) {
      const left = Math.max(0, (record.hostileUntil ?? 0) - Game.time);
      record.weight = left / Rules.fadeTicksPerPoint();
      record.at = Game.time;
      delete record.hostileUntil;
    }
    if (record.once === undefined && (record.acts.length > 0 || record.weight > 0)) record.once = true;
    return record;
  }

  // The bot's territory: rooms it owns and rooms its colonies harvest.
  // Reserved rooms and rooms marked for claiming join this list when those
  // features exist.
  static inTerritory(roomName: string): boolean {
    if (Game.rooms[roomName]?.controller?.my === true) return true;
    return Object.values(Memory.colonies ?? {}).some((colony) =>
      (colony.outposts?.sources ?? []).some((source) => source.room === roomName),
    );
  }

  static stanceOf(player: string): Stance {
    return Rules.stance(Conduct.players()[player], Game.time);
  }

  static isHostile(player: string): boolean {
    return Conduct.stanceOf(player) === "hostile";
  }

  // Has this player ever been hostile? The mark outlasts the hostility
  // itself and is only removed by the owner's forgive().
  static wasHostile(player: string): boolean {
    return Conduct.players()[player] !== undefined && Conduct.entry(player).once === true;
  }

  // May the bot attack a creep of this owner standing in this room?
  static mayTarget(owner: string, roomName: string): boolean {
    return Rules.mayTarget(owner, Conduct.stanceOf(owner), Conduct.inTerritory(roomName));
  }

  // Players who attacked a room the bot owns within WAR_MEMORY_TICKS.
  // Hostility itself fades sooner, and with it the right to fire first;
  // being ready for them does not: walls stay high and a stock is kept.
  static atWar(): string[] {
    const out: string[] = [];
    for (const [name, record] of Object.entries(Conduct.players())) {
      if (record.ally) continue;
      // Records from before the war mark existed: an act in a room that
      // is, or was, one of our colonies.
      if (record.war === undefined) {
        const last = Math.max(0, ...record.acts.filter((act) => Game.rooms[act.room]?.controller?.my || Memory.colonies?.[act.room] !== undefined).map((act) => act.tick));
        if (last > 0) record.war = last;
      }
      // A declared enemy stays one through any quiet spell.
      if (record.sworn || (record.war !== undefined && Game.time - record.war <= Tuning.WAR_MEMORY_TICKS)) out.push(name);
    }
    return out;
  }

  // Mark a player as having attacked, or brought a force against, a room
  // of ours. The mark stays with the player: it does not depend on the
  // room still being ours, nor on the few acts kept in the record.
  static noteWar(player: string): void {
    if (Rules.isNpcEnemy(player) || Rules.isProtectedNpc(player)) return;
    Conduct.entry(player).war = Game.time;
  }

  // Note a hostile act. Returns how many ticks the player is now hostile for.
  static record(player: string, room: string, what: string, kind: ActKind = "creep"): number {
    if (Rules.isNpcEnemy(player) || Rules.isProtectedNpc(player)) return 0;
    const before = Conduct.stanceOf(player);
    const record = Conduct.entry(player);
    // A league member is not dropped for a stray shot. Only a
    // sustained attack ends the alliance: ALLY_BREAK_ACTS hostile acts
    // within ALLY_BREAK_TICKS. Until then nothing is held against them.
    // An attack on our controller is never stray: one ends it. (The game
    // allows one such attack per 1,000 ticks, so patience would never
    // run out.) A hit on a building of ours counts for three.
    if (record.league && kind !== "controller") {
      if (record.slipAt === undefined || Game.time - record.slipAt > Tuning.ALLY_BREAK_TICKS) {
        record.slipAt = Game.time;
        record.slips = 0;
        Logger.notify(`League member ${player}: ${what} in ${room} at tick ${Game.time}. Not held against them unless it goes on (${Tuning.ALLY_BREAK_ACTS} acts in ${Tuning.ALLY_BREAK_TICKS} ticks ends the alliance).`);
      }
      record.slips = (record.slips ?? 0) + (kind === "structure" && Game.rooms[room]?.controller?.my ? 3 : 1);
      // Their answer to our being there: we leave that room alone for
      // a while (not our own rooms, which we do not leave).
      if (!Game.rooms[room]?.controller?.my && Memory.intel?.[room]) Memory.intel[room].back = Game.time + Tuning.ALLY_BACKOFF_TICKS;
      if (record.slips < Tuning.ALLY_BREAK_ACTS) return 0;
      delete record.slips;
      delete record.slipAt;
    }
    record.weight = Rules.weightAfterAct(record, kind, Game.time);
    record.at = Game.time;
    record.peace = 0;
    record.once = true;
    record.acts.push({ tick: Game.time, room, what });
    if (Game.rooms[room]?.controller?.my) record.war = Game.time;
    while (record.acts.length > Tuning.ACTS_KEPT) record.acts.shift();
    const lostTrust = record.ally === true || record.earned === true;
    delete record.ally;
    delete record.league;
    delete record.earned;
    const ticks = Rules.hostileTicksLeft(record, Game.time);
    if (before !== "hostile") {
      Logger.notify(
        `Player ${player} is now treated as hostile: ${what} in ${room} at tick ${Game.time}.` +
          (lostTrust ? " They were cooperative until now." : "") +
          ` Hostile for about ${ticks} ticks unless they act again.`,
      );
    }
    return ticks;
  }

  // Time a player's creeps spent in the bot's rooms without a hostile act.
  static notePeace(player: string, ticks: number): void {
    if (Rules.isNpcEnemy(player) || Rules.isProtectedNpc(player)) return;
    const record = Conduct.entry(player);
    if (Rules.weightNow(record, Game.time) > 0) return;
    record.peace = (record.peace ?? 0) + ticks;
    record.seen = Game.time;
    if (Rules.earnsCooperation(record, Game.time)) {
      record.earned = true;
      Logger.notify(`Player ${player} is now treated as cooperative: ${record.peace} ticks in our rooms without a hostile act.`);
    }
  }

  // Has the owner been told lately that this player has armed creeps here?
  // Returns true when an alert is due, and notes that it was given.
  static alertDue(player: string): boolean {
    const record = Conduct.entry(player);
    if (record.alerted !== undefined && Game.time - record.alerted < Tuning.ALERT_COOLDOWN_TICKS) return false;
    record.alerted = Game.time;
    return true;
  }

  // Owner commands.
  static forgive(player: string): boolean {
    const record = Conduct.players()[player];
    if (!record) return false;
    record.weight = 0;
    record.at = Game.time;
    record.once = false;
    delete record.hostileUntil;
    delete record.sworn;
    return true;
  }

  // The owner's word that a player is an ally. It ends any war with
  // them: the declared-enemy mark, the war mark and old hostility go.
  static ally(player: string): void {
    const record = Conduct.entry(player);
    record.ally = true;
    delete record.sworn;
    delete record.war;
    delete record.hostileUntil;
    record.weight = 0;
    record.at = Game.time;
    record.acts = [];
  }

  // The owner's word that a player means to destroy us. War with them
  // no longer fades with time; forgive() or unsworn() ends it.
  static sworn(player: string): void {
    const record = Conduct.entry(player);
    record.sworn = true;
    delete record.ally;
    delete record.league;
    delete record.earned;
  }

  static unsworn(player: string): boolean {
    const record = Conduct.players()[player];
    if (!record?.sworn) return false;
    delete record.sworn;
    return true;
  }

  // The owner's word that a player is in our league: an ally, and more.
  // League members may pass through and wait in our rooms, room
  // agreements are kept with them, a stray shot is not held against
  // them, and where they fight back we step away.
  static league(player: string): void {
    Conduct.ally(player);
    Conduct.entry(player).league = true;
  }

  static leaguers(): string[] {
    return Object.entries(Conduct.players()).filter(([, record]) => record.league === true).map(([name]) => name);
  }

  static inLeague(player: string): boolean {
    return Memory.players?.[player]?.league === true;
  }

  // Rooms that players at war with us own, as far as scouts have seen.
  static enemyRooms(): string[] {
    const war = new Set(Conduct.atWar());
    if (war.size === 0) return [];
    return Object.entries(Memory.intel ?? {}).filter(([, intel]) => intel.owner !== undefined && war.has(intel.owner)).map(([room]) => room);
  }

  static unally(player: string): boolean {
    const record = Conduct.players()[player];
    if (!record || (!record.ally && !record.earned)) return false;
    delete record.ally;
    delete record.league;
    delete record.earned;
    record.peace = 0;
    return true;
  }

  static describe(): string[] {
    const players = Conduct.players();
    const names = Object.keys(players).sort();
    if (names.length === 0) return ["No other player is on record. Everyone is neutral."];
    const lines: string[] = [];
    for (const name of names) {
      const record = Conduct.entry(name);
      const stance = Rules.stance(record, Game.time);
      let text = `${name}: `;
      if (stance === "hostile") text += `HOSTILE for ${Rules.hostileTicksLeft(record, Game.time)} more ticks`;
      else if (stance === "cooperative") text += record.league ? "LEAGUE member (set by you): passage, room agreements, patience for stray shots" : record.ally ? "cooperative (set by you)" : "cooperative (earned by peaceful contact)";
      else text += `neutral, ${record.peace ?? 0} of ${Tuning.COOPERATIVE_AFTER_PEACE_TICKS} peaceful ticks toward cooperative`;
      lines.push(text);
      for (const act of record.acts) lines.push(`  tick ${act.tick} in ${act.room}: ${act.what}`);
    }
    return lines;
  }
}
