import { Tuning } from "../config/Tuning";
import { EntryScore, SiegeMap, Tile } from "./EntryScore";
import { SiegeFacts } from "./SiegeScan";

// War of attrition: a creep standing on an exit tile changes rooms every
// tick without moving, so it is in the target room, and under its
// towers, only every other tick. Each tower shot costs the defender 10
// energy whether it kills or not. This works out the exit tile where the
// towers hurt least, the cheapest body per energy drained, and whether
// the trade is in our favour at all (docs/guide/siege-plan.md, "war of
// attrition"). Pure: no game objects.
export interface BounceBody {
  tough: number;
  heal: number;
  move: number;
  cost: number;
  hits: number;
  sustained: boolean; // its healing covers the fire, so it lasts its whole life
  passes: number; // times it stands in the room before it dies or ages out
  theirs: number; // energy the towers spend on it
  ratio: number; // theirs / cost
}

export interface AttritionPlan {
  ok: boolean;
  why: string;
  tile?: Tile; // the exit tile in the target room
  mirror?: Tile; // the tile it bounces to in the room next door
  damage?: number; // raw damage of one volley there, every tower firing
  towers?: number;
  body?: BounceBody;
  probe?: BounceBody; // TOUGH and one MOVE: lives through one volley and shows how many towers fire
}

export type Side = "west" | "east" | "north" | "south";

export class Attrition {
  // Where room `to` lies as seen from `from`, if they touch.
  static side(from: string, to: string): Side | undefined {
    const at = (name: string): [number, number] | undefined => {
      const m = /^([WE])(\d+)([NS])(\d+)$/.exec(name);
      return m ? [m[1] === "W" ? -Number(m[2]) - 1 : Number(m[2]), m[3] === "N" ? -Number(m[4]) - 1 : Number(m[4])] : undefined;
    };
    const a = at(from);
    const b = at(to);
    if (!a || !b) return undefined;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    if (Math.abs(dx) + Math.abs(dy) !== 1) return undefined;
    return dx === -1 ? "west" : dx === 1 ? "east" : dy === -1 ? "north" : "south";
  }

  static mirror(tile: Tile): Tile {
    return { x: tile.x === 0 ? 49 : tile.x === 49 ? 0 : tile.x, y: tile.y === 0 ? 49 : tile.y === 49 ? 0 : tile.y };
  }

  // The exit tile where one volley of every tower hurts least.
  static exit(map: SiegeMap, side?: Side): { tile: Tile; damage: number } | undefined {
    let best: { tile: Tile; damage: number } | undefined;
    for (const s of side ? [side] : (["west", "east", "north", "south"] as Side[])) {
      for (let i = 1; i <= 48; i++) {
        const tile = s === "west" ? { x: 0, y: i } : s === "east" ? { x: 49, y: i } : s === "north" ? { x: i, y: 0 } : { x: i, y: 49 };
        if (!map.walkable(tile.x, tile.y)) continue;
        const damage = EntryScore.damageAt(map, tile);
        if (!best || damage < best.damage) best = { tile, damage };
      }
    }
    return best;
  }

  static cost(tough: number, heal: number, move: number): number {
    return tough * 10 + heal * 250 + move * 50;
  }

  // What one body does against a volley of `damage` from `towers` towers
  // every other tick, after walking `walk` tiles to get there.
  static judge(tough: number, heal: number, move: number, damage: number, towers: number, walk: number): BounceBody | undefined {
    const parts = tough + heal + move;
    if (move < 1 || parts > 50) return undefined;
    // Plain ground: each part that is not MOVE tires it by 2 a step, each
    // MOVE takes 2 off a tick.
    const slow = Math.max(1, Math.ceil((tough + heal) / move));
    const working = 1500 - walk * slow - 20;
    if (working < 100) return undefined;
    const life = Math.floor(working / 2);
    const hits = parts * 100;
    const healed = heal * 12 * 2; // it heals itself on both ticks of a bounce
    // The first volley lands with one tick of healing behind it.
    if (hits + heal * 12 <= damage) return undefined;
    const sustained = healed >= damage * Tuning.SIEGE_ATTRITION_HEAL_MARGIN && hits >= damage + 100;
    const passes = sustained ? life : Math.min(life, Math.max(1, Math.floor((hits - 1) / Math.max(1, damage - healed))));
    const cost = Attrition.cost(tough, heal, move);
    const theirs = passes * towers * 10;
    return { tough, heal, move, cost, hits, sustained, passes, theirs, ratio: theirs / cost };
  }

  // The body that drains most per energy of ours, among all mixes of
  // TOUGH, HEAL and MOVE the spawn can afford.
  static body(damage: number, towers: number, energy: number, walk: number): BounceBody | undefined {
    let best: BounceBody | undefined;
    for (let heal = 0; heal <= 40 && heal * 250 + 50 <= energy; heal++) {
      for (let tough = 0; tough <= 30; tough++) {
        for (let move = 1; move <= 25 && tough + heal + move <= 50; move++) {
          if (Attrition.cost(tough, heal, move) > energy) break;
          const b = Attrition.judge(tough, heal, move, damage, towers, walk);
          if (b && (!best || b.ratio > best.ratio + 1e-9 || (Math.abs(b.ratio - best.ratio) <= 1e-9 && b.cost < best.cost))) best = b;
        }
      }
    }
    return best;
  }

  // TOUGH and one MOVE, enough to live through one full volley: what it
  // loses shows how many towers really fire at the border.
  static probe(damage: number, towers: number, energy: number): BounceBody | undefined {
    const tough = Math.min(49, Math.floor(damage / 100) + 1, Math.floor((energy - 50) / 10));
    if (tough < 0) return undefined;
    const hits = (tough + 1) * 100;
    return { tough, heal: 0, move: 1, cost: Attrition.cost(tough, 0, 1), hits, sustained: false, passes: Math.max(1, Math.ceil(hits / Math.max(1, damage))), theirs: 0, ratio: 0 };
  }

  static text(b: BounceBody): string {
    return [b.tough ? `${b.tough} TOUGH` : "", b.heal ? `${b.heal} HEAL` : "", `${b.move} MOVE`].filter(Boolean).join(", ");
  }

  static plan(facts: SiegeFacts, energy: number, walk: number, side?: Side, measured?: number): AttritionPlan {
    const towers = facts.map.towers.length;
    if (towers === 0) return { ok: false, why: "there is no tower to wear down" };
    if (facts.towerEnergy < towers * 10) return { ok: false, why: "the towers are empty already" };
    const exit = Attrition.exit(facts.map, side);
    if (!exit) return { ok: false, why: "no exit tile on that side is open" };
    const damage = measured ?? exit.damage;
    const firing = measured ? Math.max(1, Math.round(measured / (exit.damage / towers))) : towers;
    const body = Attrition.body(damage, firing, energy, walk);
    const probe = Attrition.probe(exit.damage, towers, energy);
    const base = { tile: exit.tile, mirror: Attrition.mirror(exit.tile), damage, towers: firing, body, probe };
    if (!body || !probe) return { ...base, ok: false, why: `no body of ${energy} energy lives through a volley of ${Math.round(damage)} at ${exit.tile.x},${exit.tile.y}` };
    const trade = `${Attrition.text(body)} (${body.cost} energy) at exit ${exit.tile.x},${exit.tile.y} takes ${Math.round(damage)} every other tick from ${firing} tower${firing === 1 ? "" : "s"} and ${body.sustained ? "heals it all" : `dies after ${body.passes} volleys`}: the defender spends about ${body.theirs} energy on it, ${body.ratio.toFixed(1)} for each 1 of ours`;
    if (body.ratio < Tuning.SIEGE_ATTRITION_RATIO) return { ...base, ok: false, why: `wearing the towers down does not pay: ${trade}, and it must be at least ${Tuning.SIEGE_ATTRITION_RATIO}` };
    // Whether the room can keep this up: a bounce costs it 5 a tower a
    // tick, a source brings in 10. Outposts are not seen from here.
    const income = (facts.sources ?? 2) * 10;
    const net = firing * 5 - income;
    const dry = net > 0 ? `; its own sources do not cover that, so ${facts.towerEnergy + facts.stored} stored energy lasts about ${Math.ceil((facts.towerEnergy + facts.stored) / net)} ticks unless outposts feed it` : `; that is ${Math.round((firing * 500) / income)}% of what its own sources bring in`;
    return { ...base, ok: true, why: `${trade}${dry}` };
  }
}
