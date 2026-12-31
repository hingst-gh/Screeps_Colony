import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { ReservePlan } from "../../outposts/ReservePlan";
import { RemotePlan } from "../../outposts/RemotePlan";
import { Intel } from "../../world/Intel";
import { ColonyChild } from "./ColonyChild";

// Keeps the rooms a colony harvests in reserved, where the Outposts
// process has worked out that it pays. A reserved room's sources hold
// twice as much, and nobody else can reserve or claim it meanwhile.
//
// A reserver is ordered only when the reservation is about to run low:
// its CLAIM parts add more than runs down, so one creep every so often
// is enough and none stands there the whole time.
export class ReserveProcess extends ColonyChild {
  static readonly TYPE = "reserve";

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const plans = this.colony.outposts?.reserve ?? {};
    const body = Bodies.build("reserver", view.room.energyCapacityAvailable);
    const me = view.spawns[0]?.owner.username;
    const calm = this.colony.threat < 2;
    const lines: string[] = [];

    // Wishes that no longer belong to a planned room are taken back.
    for (const key of Object.keys(ColonyStore.of(home).spawn)) {
      if (key.startsWith("rsv:") && !plans[key.slice(4)]?.ok) ColonyStore.withdraw(home, key);
    }
    for (const [room, plan] of Object.entries(plans)) {
      if (!plan.ok) {
        lines.push(`${room}: not reserved. ${plan.why ?? `The extra energy would be ${plan.ratio.toFixed(1)} times the extra cost, under the ${plan.need ?? Tuning.REMOTE_MIN_RETURN} needed.`}`);
        continue;
      }
      const intel = Intel.of(room);
      const ours = intel?.reserver !== undefined && intel.reserver === me;
      const left = ours && intel?.resv !== undefined ? Math.max(0, intel.resv - (Game.time - intel.at)) : 0;
      // A standing reserver's successor is ordered a creep's spawn time
      // earlier still: the spawn may be busy, and a gap of one tick
      // ends the reservation.
      const lead = body.length * CREEP_SPAWN_TIME + RemotePlan.walk(plan.distance, body, false) + (plan.stand ? Tuning.RESERVE_STAND_MARGIN : 0);
      // With one CLAIM part the room is reserved only while a reserver
      // stands there: one is kept there, the next made in time to overlap.
      const renew = plan.stand ? true : ReservePlan.renew(left, lead);
      const blocked = !calm
        ? "the home room is under attack"
        : Intel.unsafe(room)
          ? "armed enemies were seen there"
          : Memory.expansion?.target?.room === room
            ? "it is about to be claimed as a colony"
            : undefined;
      const key = `rsv:${room}`;
      // RULE: when a room we are digging in would be without its
      // reservation by the time a reserver ordered now gets there, that
      // reserver goes before builders. (Seen live: a reserver ordered
      // with 371 ticks to spare stood at a busy spawn behind two
      // builders for 570 ticks; the reservation lapsed for 635 ticks
      // and the source gave 5.8 a tick instead of 9.9.)
      const dug = ColonyStore.byRole(home, "remoteMiner").some((c) => c.memory.out === room);
      const covered = plan.stand
        ? ColonyStore.byRole(home, "reserver").some((c) => c.memory.out === room && Lifecycle.counts(c, lead))
        : left - lead > Tuning.RESERVE_RENEW_BELOW * Tuning.RESERVE_URGENT_SHARE;
      const urgent = dug && !covered;
      if (blocked || !renew || body.length === 0) {
        ColonyStore.withdraw(home, key);
      } else {
        ColonyStore.request(home, {
          key,
          role: "reserver",
          kind: "reserver",
          want: 1,
          priority: urgent ? Tuning.SPAWN_PRIORITY_RESERVER_DUE : Tuning.SPAWN_PRIORITY_RESERVER,
          // Never a successor while one is alive: the wish itself comes
          // back when the reservation runs low again. A standing
          // reserver is followed by the next before it dies.
          lead: plan.stand ? lead : 0,
          memory: { out: room },
          by: this.label,
          reason: plan.stand ? `reserving ${room}: with one CLAIM part a reserver has to stand there the whole time` : `reserving ${room}: ${left} ticks of reservation left, and a reserver takes about ${lead} to get there`,
        });
      }
      if (plan.stand) {
        lines.push(`${room}: ${ours ? "reserved" : "not reserved yet"}. The extra energy is ${plan.ratio.toFixed(1)} times the extra cost. With one CLAIM part a reserver stands there the whole time and the next is made ${lead} ticks before it dies.` + (blocked ? ` None is ordered: ${blocked}.` : ""));
        continue;
      }
      lines.push(
        `${room}: reserved for another ${left} ticks. The extra energy is ${plan.ratio.toFixed(1)} times the extra cost. One reserver adds about ${plan.cycle} ticks. ` +
          (blocked ? `None is ordered: ${blocked}.` : renew ? "One is ordered now." : `The next is ordered when ${Tuning.RESERVE_RENEW_BELOW + lead} ticks are left.`),
      );
    }

    const reservers = ColonyStore.byRole(home, "reserver");
    for (const creep of reservers) this.direct(creep, plans);
    this.state.lines = lines;
    this.state.reservers = reservers.length;
  }

  private direct(creep: Creep, plans: { [room: string]: ReserveMemory }): void {
    if (creep.spawning) return;
    const room = creep.memory.out;
    const plan = room ? plans[room] : undefined;
    const home = this.roomName;
    const task = (t: TaskMemory): void => {
      creep.memory.task = { ...t, by: this.label };
    };
    // Its room was given up, or enemies are there: come home and wait.
    if (!room || !plan?.ok || Intel.unsafe(room)) {
      if (creep.pos.roomName !== home && (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home)) {
        const hub = this.view?.hub ?? this.view?.spawns[0]?.pos;
        task({ t: "travel", id: "", room: home, x: hub?.x, y: hub?.y, why: room && plan?.ok ? `armed enemies were seen in ${room}` : "its room is no longer reserved" });
      }
      return;
    }
    if (creep.memory.task) return;
    const controller = creep.pos.roomName === room ? creep.room.controller : undefined;
    if (!controller) {
      task({ t: "travel", id: "", room, x: plan.x, y: plan.y, why: `going to the controller in ${room}` });
      return;
    }
    // Someone else holds it now. Outposts stops working the room at its
    // next look; nothing is done against the holder here.
    const holder = controller.owner?.username ?? controller.reservation?.username;
    if (holder && holder !== creep.owner.username) return;
    task({ t: "reserve", id: controller.id, why: `keeping ${room} reserved, so its sources hold twice as much` });
  }

  override status(): string {
    return `${this.state.reservers ?? 0} reservers, ${((this.state.lines as string[] | undefined) ?? []).length} rooms considered`;
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Reserves the rooms this colony harvests in when that pays: a reserved room's sources hold 3,000 energy instead of 1,500.",
      ...(lines.length > 0 ? lines : ["No room is being considered: no remote source is worked yet."]),
    ];
  }
}
