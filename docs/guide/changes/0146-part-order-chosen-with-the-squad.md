# 0146: The part order is chosen with the squad

## The question

After note 0144 (MOVE in front, weapons behind) the owner pointed at
its weak spot: a creep that cannot get in reach does no damage at all,
so a creep that loses all its MOVE first may be worse off than one that
loses weapons and speed turn about. His expectation: with healing in
the squad, MOVE in front; without, a mixed order, or a fighter that can
heal itself and get back into the fight.

## What the game does

Read from the engine (`processor/intents/creeps/intents.js`): in one
tick a creep that heals does not make a close attack (`attack` gives
way to `heal`), but it can shoot and heal together (`rangedAttack`
only gives way to ranged healing). So a close fighter with a HEAL part
of its own must choose each tick; out of reach, healing costs it
nothing.

## How it was measured

The first study had enemies that always keep away or always stand. A
third habit was added to the battle model, `dodge`: the enemy keeps out
of reach of a close fighter that can no longer step every tick, shoots
it from range 3 if it can, and goes for the others first.

Close fighters of 4, 8 and 12 ATTACK, one to three of them, alone or
with a 5-HEAL healer, against five kinds of enemy in four sizes on
road, plain and swamp: 540 fights an order
(`test/combat/PartOrder.test.ts`, `ORDER_OUT=<file>` writes the table).

| Order | Alone: wins | Alone: damage | With healer: wins | With healer: damage |
| --- | --- | --- | --- | --- |
| MOVE, weapons (note 0144) | 165 | 802,120 | 258 | 1,004,620 |
| weapons and MOVE alternating | 176 | 792,370 | 258 | 965,000 |
| weapons, MOVE | 154 | 692,750 | 196 | 776,140 |
| half the weapons, MOVE, the other half | 180 | 821,510 | 250 | 949,690 |

The owner was right on both counts. Without healing, MOVE in front is
not the best order: it wins 165, alternating 176, and weapons on both
sides of the MOVE parts 180 with the most damage. With a healer, MOVE
in front is best again (as many wins as alternating, more damage).
Against enemies that stand and fight, MOVE in front is best either way;
the mixed orders gain against enemies with ranged attack.

A HEAL part of the fighter's own (looked at in a smaller run, 324
fights, one HEAL and one MOVE added to each fighter, 300 energy): wins
rose by about a quarter whatever the order. That is a body kind of its
own and is not built here.

## What changed

- `Bodies.build(kind, energy, tough, "split")` and `Bodies.split`: the
  same parts as TOUGH, half the weapons, all MOVE, the other half.
- `SquadPlan.order`: once the chooser has settled on a squad, it plays
  both orders for its close fighters and guards against the harder
  group (the one bodies are cut against), with the enemy acting as
  expected and with the enemy stepping away from the slowed. The split
  order goes only where it does better by a twentieth of the squad's
  price and still wins the expected fight. Four more model fights a
  choice.
- The form carries `order`, the spawn request too, and the squad line
  in `explain("Guard ROOM")` says "weapons on both sides of MOVE".
- `Playbooks.enemy("dodge")` and `Playbooks.slowed`.

## Limits

- Only the split order is offered beside the usual one; alternating
  came close behind it and is not offered.
- Healers, ranged guards, home defenders and siege bodies are
  unchanged. A squad set by hand with `squad()` keeps MOVE in front.
- The battle model's enemy is a guess at how a real one acts. Invaders
  are simpler than `dodge`; a player may be cleverer.
