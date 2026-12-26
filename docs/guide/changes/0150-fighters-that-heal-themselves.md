# 0150: Fighters that heal themselves

## Why

The owner's idea from the part-order discussion: a fighter that cannot
move stays out of the fight, but "if the nonmoving attacker can heal
then it eventually will be back in the fight". Note 0146 found that one
HEAL part on each close fighter raised wins by about a quarter.

## What the game allows

A creep that heals does not make a close attack in the same tick; it
can shoot and heal together. So a fighter with HEAL strikes when an
enemy is beside it and heals when none is.

## First attempt, and what it showed

Offered simply as a cheaper way to win, HEAL parts were never chosen:
for the 300 energy of one HEAL and its MOVE a fighter gets more than
two further ATTACK sets, and in a fight to the end those win sooner.

What the price of a squad leaves out is what the fight uses up. The
battle model counted only creeps that die. A creep that survives with
half its parts shot away, and no healer anywhere, stays that way: it
is half a creep for the rest of its life. A fighter with HEAL of its
own mends itself after the fight and is whole for the next one.

## What changed

- **Bodies.** `Bodies.build(kind, energy, tough, order, heal)`: HEAL
  parts at the very back, each with a MOVE added to the others. The
  form and the spawn request carry `heal`.
- **The chooser** (`SquadPlan.mend`). For a squad without a healer,
  against enemies that can hurt it, the squad is played against the
  harder group as it is, and with one and two HEAL parts on each close
  fighter and guard (at the same size, and cut down again). Each is
  weighed by its price plus what the fight uses up: creeps that die
  and, with no HEAL in the squad, the share of the survivors' price
  their missing hit points stand for. The lowest sum that still wins
  goes. Up to 15 more model fights a choice; a whole choice took 3 to
  52 ms in tests.
- **The fight.** In reach it strikes; out of reach it heals itself or a
  hurt creep of ours beside it; after the fight, while waiting, pulled
  back or on the way, it heals itself.
- **The battle model.** A unit with ATTACK and HEAL strikes when a foe
  is beside it instead of healing (`Playbooks`), and a battle's result
  now says what the survivors are short of (`Outcome.hurt`).

## In the model

| Group | Room | Before | Now |
| --- | --- | --- | --- |
| The boosted Invader of W27S22 | 1,300 | 1 close fighter, 770 | the same with 1 HEAL, 940; saves 364 in the end |
| Two ranged raiders of 6 | 2,300 | 1 close fighter, 1,290 | with 1 HEAL, 1,590; saves 884 |
| Two mixed raiders (6 ATTACK, 2 RANGED_ATTACK) | 2,300 | 2 close fighters, 2,580 | with 1 HEAL each, 3,180; saves 238 |

Chosen in 8 of 48 sample fights; never beside a healer, never against
a group that cannot hurt the squad.

## Limits

- Ranged guards and healers are unchanged. Not boosted on fighters.
- A squad set by hand with `squad()` cannot ask for HEAL parts yet.
- "What the fight uses up" comes from one model fight against the
  harder group; a real one will differ.
