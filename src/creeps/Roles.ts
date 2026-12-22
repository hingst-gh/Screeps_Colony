// Works out what a creep is good for from its body alone. Used when the bot
// meets a creep it has no notes on: one left by the old bot, or one whose
// memory was lost.
export class Roles {
  static forBody(parts: BodyPartConstant[]): Role {
    const work = parts.includes("work");
    const carry = parts.includes("carry");
    const move = parts.includes("move");
    if (!move) return "idle";
    if (parts.includes("attack")) return "defender";
    if (work && carry) return "pioneer";
    if (work) return "miner";
    if (carry) return "hauler";
    return "idle";
  }
}
