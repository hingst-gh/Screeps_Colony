# 0144: The part order of fighting bodies

## The question

The owner asked for the best order of parts in a squad body: TOUGH in
front, and after that perhaps weapons and MOVE alternating, so that a
creep always has enough MOVE for the weapons it has left and no MOVE to
spare once weapons are destroyed. He asked for it to be measured
through whole fights and built if it holds.

## What the game does (read from the engine's source)

- Damage destroys parts from the front. A creep's state follows from
  its hit points alone: the last parts of the body are the ones that
  work (`creeps/_recalc-body.js`). Healing brings parts back, back to
  front.
- **A destroyed part still weighs.** A step costs fatigue for every
  part that is not MOVE (or empty CARRY), working or not
  (`movement.js`); only working MOVE parts take fatigue off, 2 each a
  tick (`creeps/tick.js`).

So there is never "MOVE to spare" after weapons are destroyed: the
creep is as heavy as on the day it was made. Every MOVE lost slows it,
every weapon lost only weakens it. The order of parts decides which of
the two a hurt creep gives up first.

## How it was measured

The battle model did not count fatigue; now it does when a battle names
its ground (`ground`: 1 road, 2 plain, 10 swamp). Six orders of the same
parts were played through 156 fights: 13 kinds of fight, each against
four sizes of enemy, on road, plain and swamp
(`test/combat/PartOrder.test.ts`; `ORDER_OUT=<file>` writes this table).

```
== close fighters against close fighters
weapons, MOVE                  wins 6/12, losses 6, damage dealt 2078, own hits left 940
alternating                    wins 9/12, losses 3, damage dealt 2655, own hits left 1310
MOVE, weapons                  wins 12/12, losses 0, damage dealt 3300, own hits left 1600
MOVE, weapons, one MOVE        wins 12/12, losses 0, damage dealt 3300, own hits left 1548
half MOVE, weapons, half MOVE  wins 9/12, losses 3, damage dealt 2663, own hits left 1303
weapons, MOVE, one weapon      wins 9/12, losses 3, damage dealt 2513, own hits left 1033

== close fighters against ranged that keep away
weapons, MOVE                  wins 0/12, losses 12, damage dealt 110, own hits left 0
alternating                    wins 0/12, losses 12, damage dealt 238, own hits left 0
MOVE, weapons                  wins 0/12, losses 12, damage dealt 50, own hits left 0
MOVE, weapons, one MOVE        wins 0/12, losses 12, damage dealt 50, own hits left 0
half MOVE, weapons, half MOVE  wins 1/12, losses 11, damage dealt 236, own hits left 52
weapons, MOVE, one weapon      wins 1/12, losses 11, damage dealt 338, own hits left 48

== close fighters against ranged that stand
weapons, MOVE                  wins 8/12, losses 4, damage dealt 2854, own hits left 1451
alternating                    wins 11/12, losses 1, damage dealt 3412, own hits left 1791
MOVE, weapons                  wins 11/12, losses 1, damage dealt 3477, own hits left 1855
MOVE, weapons, one MOVE        wins 11/12, losses 1, damage dealt 3462, own hits left 1848
half MOVE, weapons, half MOVE  wins 11/12, losses 1, damage dealt 3417, own hits left 1793
weapons, MOVE, one weapon      wins 10/12, losses 2, damage dealt 3248, own hits left 1544

== guards against guards
weapons, MOVE                  wins 3/12, losses 6, damage dealt 2646, own hits left 1187
alternating                    wins 6/12, losses 6, damage dealt 3569, own hits left 1546
MOVE, weapons                  wins 9/12, losses 3, damage dealt 4921, own hits left 2123
MOVE, weapons, one MOVE        wins 9/12, losses 3, damage dealt 4688, own hits left 2094
half MOVE, weapons, half MOVE  wins 9/12, losses 3, damage dealt 4295, own hits left 1873
weapons, MOVE, one weapon      wins 6/12, losses 6, damage dealt 2973, own hits left 1196

== guards against ranged that keep away
weapons, MOVE                  wins 9/12, losses 3, damage dealt 1903, own hits left 2597
alternating                    wins 11/12, losses 1, damage dealt 2287, own hits left 2815
MOVE, weapons                  wins 11/12, losses 1, damage dealt 2282, own hits left 2665
MOVE, weapons, one MOVE        wins 11/12, losses 1, damage dealt 2293, own hits left 2604
half MOVE, weapons, half MOVE  wins 10/12, losses 2, damage dealt 2143, own hits left 2743
weapons, MOVE, one weapon      wins 9/12, losses 3, damage dealt 1963, own hits left 2633

== ranged that keep away against close fighters
weapons, MOVE                  wins 12/12, losses 0, damage dealt 4100, own hits left 3130
alternating                    wins 12/12, losses 0, damage dealt 4100, own hits left 3130
MOVE, weapons                  wins 12/12, losses 0, damage dealt 4100, own hits left 3140
MOVE, weapons, one MOVE        wins 12/12, losses 0, damage dealt 4100, own hits left 3140
half MOVE, weapons, half MOVE  wins 12/12, losses 0, damage dealt 4100, own hits left 3140
weapons, MOVE, one weapon      wins 12/12, losses 0, damage dealt 4100, own hits left 3130

== ranged that keep away against guards
weapons, MOVE                  wins 5/12, losses 7, damage dealt 2738, own hits left 908
alternating                    wins 6/12, losses 6, damage dealt 3043, own hits left 975
MOVE, weapons                  wins 6/12, losses 6, damage dealt 3262, own hits left 858
MOVE, weapons, one MOVE        wins 6/12, losses 6, damage dealt 3209, own hits left 849
half MOVE, weapons, half MOVE  wins 5/12, losses 7, damage dealt 2899, own hits left 839
weapons, MOVE, one weapon      wins 6/12, losses 6, damage dealt 2970, own hits left 1017

== ranged against ranged, both keeping away
weapons, MOVE                  wins 6/12, losses 6, damage dealt 1899, own hits left 1083
alternating                    wins 6/12, losses 6, damage dealt 2121, own hits left 1085
MOVE, weapons                  wins 9/12, losses 3, damage dealt 2588, own hits left 1387
MOVE, weapons, one MOVE        wins 9/12, losses 3, damage dealt 2556, own hits left 1372
half MOVE, weapons, half MOVE  wins 8/12, losses 4, damage dealt 2332, own hits left 1233
weapons, MOVE, one weapon      wins 6/12, losses 6, damage dealt 1978, own hits left 1090

== close fighters with a healer against close fighters
weapons, MOVE                  wins 0/12, losses 12, damage dealt 2015, own hits left 0
alternating                    wins 6/12, losses 6, damage dealt 3540, own hits left 1030
MOVE, weapons                  wins 6/12, losses 3, damage dealt 4043, own hits left 1405
MOVE, weapons, one MOVE        wins 6/12, losses 6, damage dealt 3893, own hits left 1105
half MOVE, weapons, half MOVE  wins 6/12, losses 6, damage dealt 3540, own hits left 1013
weapons, MOVE, one weapon      wins 3/12, losses 9, damage dealt 2558, own hits left 545

== close fighters with a healer against ranged that keep away
weapons, MOVE                  wins 0/12, losses 12, damage dealt 5, own hits left 0
alternating                    wins 0/12, losses 12, damage dealt 131, own hits left 0
MOVE, weapons                  wins 0/12, losses 12, damage dealt 83, own hits left 0
MOVE, weapons, one MOVE        wins 0/12, losses 12, damage dealt 10, own hits left 0
half MOVE, weapons, half MOVE  wins 0/12, losses 12, damage dealt 93, own hits left 0
weapons, MOVE, one weapon      wins 0/12, losses 12, damage dealt 186, own hits left 0

== ranged with a healer, keeping away, against guards
weapons, MOVE                  wins 4/12, losses 8, damage dealt 3403, own hits left 837
alternating                    wins 4/12, losses 8, damage dealt 3883, own hits left 798
MOVE, weapons                  wins 4/12, losses 7, damage dealt 3962, own hits left 828
MOVE, weapons, one MOVE        wins 4/12, losses 7, damage dealt 3810, own hits left 827
half MOVE, weapons, half MOVE  wins 5/12, losses 7, damage dealt 4046, own hits left 970
weapons, MOVE, one weapon      wins 4/12, losses 8, damage dealt 3548, own hits left 838

== close fighters with 4 TOUGH against close fighters
weapons, MOVE                  wins 9/12, losses 3, damage dealt 2940, own hits left 2108
alternating                    wins 12/12, losses 0, damage dealt 3700, own hits left 2408
MOVE, weapons                  wins 12/12, losses 0, damage dealt 3700, own hits left 2835
MOVE, weapons, one MOVE        wins 12/12, losses 0, damage dealt 3700, own hits left 2813
half MOVE, weapons, half MOVE  wins 12/12, losses 0, damage dealt 3700, own hits left 2708
weapons, MOVE, one weapon      wins 9/12, losses 3, damage dealt 3090, own hits left 2145

== the healer's own order, beside close fighters, against ranged
weapons, MOVE                  wins 8/12, losses 4, damage dealt 3688, own hits left 1955
alternating                    wins 8/12, losses 4, damage dealt 3890, own hits left 2005
MOVE, weapons                  wins 8/12, losses 4, damage dealt 3928, own hits left 2155
MOVE, weapons, one MOVE        wins 8/12, losses 4, damage dealt 3928, own hits left 2122
half MOVE, weapons, half MOVE  wins 8/12, losses 4, damage dealt 3890, own hits left 2025
weapons, MOVE, one weapon      wins 8/12, losses 4, damage dealt 3688, own hits left 1971

== all 156 fights
weapons, MOVE                  wins 70, losses 83, damage dealt 364530, own hits left 194314
alternating                    wins 91, losses 65, damage dealt 438830, own hits left 226712
MOVE, weapons                  wins 100, losses 52, damage dealt 476320, own hits left 250214
MOVE, weapons, one MOVE        wins 100, losses 55, damage dealt 467970, own hits left 243858
half MOVE, weapons, half MOVE  wins 96, losses 60, damage dealt 448240, own hits left 236264
weapons, MOVE, one weapon      wins 83, losses 73, damage dealt 397800, own hits left 206260
```

## The answer

**TOUGH, then all MOVE, then the weapons** (RANGED_ATTACK behind
ATTACK, HEAL last). It wins most (100 of 156, against 70 for today's
weapons-in-front and 91 for alternating), deals 31% more damage than
weapons in front and 9% more than alternating, and comes out with the
most hit points left.

Why: a fight in the open is decided in contact. A creep with MOVE in
front strikes at full strength until its last 100 hit points; one with
weapons in front is harmless at half health, though it can still run.
Alternating gives up both at once: at half health it has half its
weapons and half its speed, and half speed neither catches nor escapes
anything.

Where it does not help: close fighters against ranged creeps that keep
their distance lose in every order, because they never arrive. That is
a matter of which kinds go (the squad chooser), not of part order.
Keeping one MOVE at the very back made no difference worth having: one
MOVE carrying a whole body moves a tile every several ticks.

The one case for weapons in front is a creep meant to run when hurt.
Ours do not: a squad wins or loses together, and a healer keeps beside
it.

## What changed

- `Bodies`: guard, close fighter (defender), ranged guard (archer) and
  healer (medic) are built MOVE first, weapons behind; TOUGH and its
  MOVE in front of that. Home defenders use the same bodies. Behind a
  rampart the order makes no difference; in the open it is the better
  one.
- `BattleSim`: fatigue (opt-in by `ground`). `SquadPlan` plays its
  fights on plain ground and reckons with enemies built weapons-last.
- Not changed: siege, keeper and power bank bodies belong to their own
  code; their threads have been told the result.

## Limits

The model is open ground with one enemy habit a side, and it has no
towers. Under tower fire at a distance a creep may want to keep its
speed to get out; that is a siege question.
