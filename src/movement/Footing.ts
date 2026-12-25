// What a step costs a creep on each kind of ground, in ticks.
//
// Every body part that is not MOVE (CARRY only while it holds something)
// tires the creep by 2 a step on plain ground, 10 in swamp and 1 on a
// road; every MOVE part takes 2 off a tick. So a creep with a MOVE part
// for each other part walks plain ground at full speed, one with half
// as many keeps full speed only on roads, and an empty hauler tires on
// nothing, swamp included.
//
// The path search is given these numbers, so a creep short of MOVE parts
// follows the roads, while an empty hauler cuts straight across.
export interface Footing {
  road: number;
  plain: number;
  swamp: number;
}

export class Footings {
  static of(creep: Creep): Footing {
    let moves = 0;
    let weight = 0;
    let carry = 0;
    for (const part of creep.body) {
      if (part.type === MOVE) moves++;
      else if (part.type === CARRY) carry++;
      else weight++;
    }
    // Loaded CARRY parts weigh; empty ones do not.
    weight += Math.min(carry, Math.ceil(creep.store.getUsedCapacity() / 50));
    return Footings.from(weight, moves);
  }

  static from(weight: number, moves: number): Footing {
    if (weight <= 0 || moves <= 0) return { road: 1, plain: 1, swamp: 1 };
    const ticks = (perStep: number): number => Math.max(1, Math.ceil((weight * perStep) / (moves * 2)));
    const road = ticks(1);
    // Counted in road steps, because a road is written into the room's
    // cost map as 1. Kept under 255, which the search reads as a wall.
    const inRoadSteps = (n: number): number => Math.min(200, Math.max(1, Math.round(n / road)));
    return { road: 1, plain: inRoadSteps(ticks(2)), swamp: inRoadSteps(ticks(10)) };
  }
}
