import { Tuning } from "../../config/Tuning";
import { Conduct } from "../../conduct/Conduct";
import { DefenceBoosts } from "../../labs/DefenceBoosts";
import { LabBoosts } from "../../labs/LabBoosts";
import { LabDesk } from "../../labs/LabDesk";
import { LabPlan } from "../../labs/LabPlan";
import { ColonyChild } from "./ColonyChild";

// Runs the labs (controller level 6 and up): decides which compound to
// make from the minerals the room holds, has the output labs make it,
// and keeps the labs set aside for boosting out of that. The keeper,
// run by Trade, does the carrying (labs/LabPlan.ts lists its moves).
//
// It makes boost compounds only, in the order of LAB_GOALS, each up to
// LAB_GOAL_AMOUNT. Base minerals the rooms do not dig are bought by
// the trade process, within its limits.
export class LabProcess extends ColonyChild {
  static readonly TYPE = "labs";

  run(): void {
    const view = this.view;
    if (!view) return;
    const colony = this.colony;
    LabBoosts.tidy(colony);
    const desk = LabDesk.look(view, colony);
    if (!desk) {
      this.state.note = "No labs yet (controller level 6).";
      this.sleep(50);
      return;
    }
    delete this.state.note;
    const { roles, states } = desk;
    // On alert the best fighting compounds are kept in labs, ready.
    const alert = colony.threat >= 1 || Conduct.atWar().length > 0;
    const keep = alert ? DefenceBoosts.standby(desk.stock, Math.min(Tuning.LAB_STANDBY_LABS, Math.max(0, roles.outputs.length - 1))) : {};
    if (Object.keys(keep).length > 0) {
      if (!colony.standby) this.decide(`Keeping ${Object.keys(keep).join(" and ")} loaded in the labs for defenders: ${colony.threat >= 1 ? "an enemy is about" : "we are at war with a player"}`);
      colony.standby = keep;
    } else delete colony.standby;
    this.state.standby = Object.keys(keep);
    this.state.labs = states.length;
    this.state.boosting = Object.entries(desk.boosts).map(([, b]) => `${b.amount} ${b.compound}`);
    if (!roles.feeders) {
      this.state.making = "";
      this.state.why = "Reactions need three labs within two tiles of each other.";
      return;
    }

    // What to make. Kept until the goal is met or a reagent runs out,
    // so the feeders are not emptied and refilled for nothing.
    const recipes = LabPlan.recipes(LabDesk.table());
    let reaction = desk.reaction;
    const has = (r: string): number => desk.stock[r] ?? 0;
    const spent = reaction !== undefined && (has(reaction.a) < LAB_REACTION_AMOUNT || has(reaction.b) < LAB_REACTION_AMOUNT || has(reaction.product) >= Tuning.LAB_GOAL_AMOUNT + Tuning.LAB_BATCH);
    if (!reaction || spent || Game.time % Tuning.LAB_REPLAN_TICKS === 0) {
      const next = LabPlan.next(Tuning.LAB_GOALS, Tuning.LAB_GOAL_AMOUNT, Tuning.LAB_MIN_REAGENT, desk.stock, recipes);
      // An unfinished batch is not dropped for an equal choice.
      if (!reaction || spent || (next && next.product !== reaction.product && has(reaction.product) >= Tuning.LAB_GOAL_AMOUNT)) {
        if ((next?.product ?? "") !== (reaction?.product ?? "")) this.decide(next ? `The labs make ${next.product} from ${next.a} and ${next.b} next` : "The labs have nothing to make: no goal can be made from the minerals in the room");
        reaction = next;
        const block = (colony.labs ??= { x: -1, y: -1 });
        if (next) block.r = [next.a, next.b, next.product];
        else delete block.r;
      }
    }
    this.state.making = reaction?.product ?? "";
    this.state.why = reaction ? "" : "Nothing can be made from what the room holds.";

    // The reaction itself: every free output lab, each tick it is able.
    if (!reaction) return;
    const [fa, fb] = roles.feeders;
    if (desk.boosts[fa.id] || desk.boosts[fb.id]) {
      this.state.why = "The feeder labs are lent out for boosting; reactions wait.";
      return;
    }
    if (fa.mineral !== reaction.a || fb.mineral !== reaction.b || fa.amount < LAB_REACTION_AMOUNT || fb.amount < LAB_REACTION_AMOUNT) return;
    const byId = new Map<string, StructureLab>(desk.labs.map((lab) => [lab.id, lab]));
    const a = byId.get(fa.id)!;
    const b = byId.get(fb.id)!;
    let made = 0;
    for (const out of roles.outputs) {
      if (desk.boosts[out.id] || out.cooldown > 0) continue;
      if (out.mineral && out.mineral !== reaction.product) continue;
      if (out.amount > LAB_MINERAL_CAPACITY - LAB_REACTION_AMOUNT) continue;
      if (byId.get(out.id)!.runReaction(a, b) === OK) made += LAB_REACTION_AMOUNT;
    }
    if (made > 0) this.state.made = ((this.state.made as number | undefined) ?? 0) + made;
  }

  override status(): string {
    if (this.state.note) return "no labs yet";
    return this.state.making ? `making ${this.state.making}` : "labs idle";
  }

  explain(): string[] {
    const head = "Runs the labs: makes boost compounds from the minerals the room holds and keeps labs ready to boost creeps. Base minerals no room of ours digs are bought by the trade process (see explain of Trade).";
    if (this.state.note) return [head, this.state.note as string];
    const boosting = (this.state.boosting as string[] | undefined) ?? [];
    return [
      head,
      `${this.state.labs ?? 0} labs. ${this.state.making ? `Making ${this.state.making}.` : "Making nothing."} ${this.state.why ?? ""} Made so far: ${this.state.made ?? 0}.`,
      ((this.state.standby as string[] | undefined) ?? []).length > 0 ? `Kept loaded for defenders while on alert: ${(this.state.standby as string[]).join(", ")} (${Tuning.LAB_STANDBY_AMOUNT} each).` : "Not on alert: no compound is kept loaded for defenders.",
      boosting.length > 0 ? `Labs set aside to boost creeps: ${boosting.join(", ")}. A request is given up after ${Tuning.LAB_BOOST_HOLD_TICKS} ticks.` : "No creep is waiting for a boost.",
      `Goals, in order, each up to ${Tuning.LAB_GOAL_AMOUNT}: ${Tuning.LAB_GOALS.join(", ")}.`,
    ];
  }
}
