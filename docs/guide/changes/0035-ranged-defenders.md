# Change 35: ranged defenders, and defenders that stay behind the wall

## Why

Drenin pointed out (2026-12-24) that every defender was close-combat
while the enemy brings ranged creeps and healers: they could hit us from
2 or 3 tiles out, and our defenders would have to leave cover to answer.
That was true. A close-combat defender on a rampart only reaches what
stands next to it, and the walk between ramparts was a plain shortest
path, which may run outside the wall.

## What changed

- **A ranged defender** (body kind `archer`): 2 RANGED_ATTACK per MOVE,
  up to 10 RANGED_ATTACK. At 1,300 energy that is 7 RANGED_ATTACK and
  4 MOVE, 70 damage a tick at up to 3 tiles. It needs little speed
  because it stands on a rampart.
- **The mix follows the force sighted** (`SiegePlan.mix`). Close combat
  does about five times the damage for the energy, but only against
  what must come next to the wall: wall-breakers and close fighters.
  So: wall-breakers alone get close-combat defenders only; a force that
  also has healers or ranged creeps gets one ranged defender in three
  (at least one); a force with nothing that must come close gets ranged
  defenders only. Up to 4 defenders in all (was 3).
- **Ranged defenders fire from a rampart** within 3 tiles of the enemy.
  They shoot what the others already hurt this tick, else the creep
  with the most HEAL, else the nearest. Their damage is counted with
  the tower's, so the tower fires at a target only when everything
  together beats the healing it gets.
- **Nobody leaves cover.** Defenders move only over tiles behind the
  rampart line (`SiegePlan.inside`, a flood fill from the spawn that
  stops at the line). When the combined damage cannot beat the enemy's
  healing they simply hold their ramparts, where they cannot be hurt.
- **The whole mix is ordered together**, and each defender is replaced
  early enough for all of them to be remade one after another.

## Limits, and what comes next

- A ranged defender is weak for its price: three of them do about what
  one tower does at long range. They matter because they add to the
  tower on one target and reach where close combat cannot.
- With walls at their war goal no defenders stand waiting, so they are
  ordered when a force is sighted in the room or remembered next door.
  A force that walks in unseen meets walls and the tower first; the war
  wall (300,000 at level 4) lasts three 12-WORK wreckers about 165
  ticks on one tile, and one defender takes about 40 ticks to make.
- Not yet: healing defenders, swapping a hurt rampart's defender,
  and planning both sides' moves ahead (next change: a record of how
  each enemy's creeps behave, a small battle simulator that plays
  plans against that record, and one planner that gives all of a
  tick's orders together).
