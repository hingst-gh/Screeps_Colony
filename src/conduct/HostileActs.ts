import { ActKind } from "./Rules";

export interface GameEvent {
  event: number;
  objectId: string;
  data?: { targetId?: string; attackType?: number };
}

// What the bot knows about an object named in an event.
export interface Party {
  mine: boolean;
  owner?: string; // player name, when someone else's
  kind: string; // "creep", "spawn", "tower", ...
}

export interface HostileAct {
  player: string;
  what: string;
  kind: ActKind; // how heavily it weighs (conduct/Rules.ts)
}

export interface EventCodes {
  attack: number;
  attackController: number;
  hitBack: number;
}

// Reads a room's event log and picks out hostile acts against us.
//
// This is the heart of "passive unless hostile first": a player is only
// ever marked hostile because of something listed here. Being present,
// however heavily armed, is not on the list.
export class HostileActs {
  static fromEvents(
    events: GameEvent[],
    resolve: (id: string) => Party | null,
    codes: EventCodes,
    controllerIsOurs: boolean,
  ): HostileAct[] {
    const acts: HostileAct[] = [];
    for (const event of events) {
      const attacker = resolve(event.objectId);
      if (!attacker || attacker.mine || !attacker.owner) continue;

      if (event.event === codes.attack) {
        // When our creep strikes theirs, the game logs their automatic
        // "hit back". That is our doing, not an act of theirs.
        if (event.data?.attackType === codes.hitBack) continue;
        const target = event.data?.targetId ? resolve(event.data.targetId) : null;
        if (target?.mine) {
          acts.push({
            player: attacker.owner,
            what: `attacked our ${target.kind}`,
            kind: target.kind === "creep" ? "creep" : "structure",
          });
        }
      } else if (event.event === codes.attackController && controllerIsOurs) {
        acts.push({ player: attacker.owner, what: "attacked our controller", kind: "controller" });
      }
    }
    return acts;
  }
}
