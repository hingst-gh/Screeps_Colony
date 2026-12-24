# Change 42: the battle model learns boosts, tower energy, repair and age

Step 2 of the siege plan (`docs/guide/siege-plan.md`, section 11). The
battle model (`src/combat/BattleSim.ts`) plays a fight on plain data
before any creep is made. It now knows four more rules of the game, so
that both the defence and the coming siege planner can ask it harder
questions.

| New | What it plays | Given by |
|---|---|---|
| Boost by kind of part | A creep's WORK can count four times while its HEAL counts once | `Unit.boost` |
| Boosted TOUGH | A living TOUGH part lets through only 70%, 50% or 30% of the damage that lands on it; parts are still lost from the front | `Unit.tough` |
| Tower energy | A shot or a repair costs 10; an empty tower does nothing; haulers bring so much a tick | `SimTower.energy`, `SimTower.refill` |
| Repair | A tower repairs 800 at 5 tiles falling to 200 at 20, in place of shooting; WORK repairs 100 a part within 3 tiles. Damage and repair land together. | `Orders.repairs`, `Order.mend`, `Battle.rampartMax` |
| Age | A creep is gone when its life runs out | `Unit.life` |

Each rule is played only when the battle gives its number. A battle
without them runs exactly as before, so today's defence sizing does not
change with this pull request.

Healing was already counted by reach (12 a part next to the target, 4
within 3 tiles, none beyond) in the model, in the towers' choice of
target and in the kill check. That item of the plan needed no change.

## Not yet used

Nothing in the live bot sets these numbers yet. Next uses, in order of
value for defence: the enemy's TOUGH boosts when sizing defenders
against a boosted force, and our own tower energy when the room's
storage is low.

## Added later: hitting back and mass attack

Two more rules from the game's engine source, asked for by the siege
thread. Like the rest of this note they change nothing in the live bot
until a plan uses them.

- **Hitting back.** A creep struck hand to hand strikes back in the
  same tick with all its ATTACK parts, whether or not it attacked
  itself. Not when the one struck stands on a rampart (the rampart
  took the blow), and not when the striker stands on one.
- **Mass attack** (`Order.mass`). In place of its single shot, a
  ranged creep does 10, 4 or 1 a RANGED_ATTACK part at 1, 2 or 3 tiles
  to every enemy creep in reach that is not on a rampart, and to every
  enemy rampart in reach. This is the answer to cheap one-part
  blockers: ten parts kill every blocker beside the creep in one tick.

Still not modelled: fatigue and swamp, which creep a tower chooses to
heal.
