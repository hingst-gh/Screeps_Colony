# Attacks on our rooms at levels 4 to 6, played in the battle model

Played 2026-12-25 with `test/combat/Assault.test.ts` (run it with
`ASSAULT_OUT=<file> npx vitest run test/combat/Assault.test.ts`).

> **Out of date in one place since siege change 88 (2026-12-25).** The
> attacking squad now keeps its wreckers beside a healer on the way in.
> Played again, the tables are the same except at level 4, peace walls,
> no defenders yet: an unboosted four now breaks the wall in 78 ticks
> and an unboosted seven in 51, losing nobody. With war walls both are
> still turned away, and levels 5 and 6 hold as before. The sentence
> under "What holds" about unboosted squads no longer holds for level 4
> at peace walls.

**Attacker.** The siege code's own squads, made in a level 8 room (12,900
energy a creep), steered by the siege code's SquadBrain. T0 is without
boosts, T1 to T3 are the three boost tiers. A squad withdraws when its
healing falls behind the damage it takes.

**Defender.** What the bot fields at that level: its towers (1 at level 4,
2 at levels 5 and 6) kept supplied, the rampart goal of the level, and the
defenders DefencePlan.choose orders against that force, already standing on
the ramparts. "Peace walls, no defenders yet" is a surprise attack. In each
cell: the result, the ticks it took, and in brackets the defenders the bot
ordered.

## What breaks us, worst first

1. **Any squad with tier 2 or 3 boosts and one wall-breaker breaks every
   wall at every level, and loses nothing.** A pair costs its owner 11,700
   energy and 3,000 compounds. At war-strength walls it is through in 78
   ticks at level 4, 221 at level 5 and 690 at level 6; at peace-strength
   walls in 40, 87 and 244. The bot orders no defenders, and that is right:
   none it can make would kill a creep that takes 30 % of the damage. Only
   safe mode stops this. With safe mode on cooldown a level 4 room is open
   in 40 to 78 ticks, less time than one defender takes to make, and a
   CLAIM creep behind the pair then has a free walk to the controller.
2. **No squad steered by the siege brain lost a single creep in any of
   its 144 wall fights.** It leaves when it is out-healed and comes back
   healed. Probing us is free.
3. **A tier 1 four gets through where the tower stands far from the wall.**
   At level 4 it is turned away when the tower stands 6 tiles off and 4
   close-combat defenders hold the wall. With the tower 12 or 20 tiles off
   the wall falls in 87 ticks, and the bot orders no defenders. The
   planning thread checked this afterwards in the defence model: no mix of
   up to 6 defenders takes that squad under 97 % of its health there, so
   ordering none is right. The levers are tower distance and wall hits. The
   same holds for a tier 1 seven at levels 5 and 6 (153 and 462 ticks).
4. **One unboosted ranged raider in a remote room beats two of our ranged
   guards without losing a part.** The fight was forced in the test. In
   the bot, GuardPlan answers "send none" for this raider at levels 4 to 7
   and keeps the harvesters away, so we lose the remote income while the
   raider stays, not the guards.
5. **Four ranged creeps with mass attack** (no wall-breaker): unboosted they
   die to the towers. With tier 1 they break a level 4 wall in 141 ticks
   (peace) or 419 (war); with tier 3 any wall, slowly (level 6: 419 and
   1,252 ticks).

## What holds

- Unboosted squads of up to seven creeps are turned away at every level,
  even by one tower, peace walls and no defenders.
- Tier 1 pairs are turned away everywhere except level 4 at peace walls
  with no defenders.
- Tower draining was not played: the bot's towers already hold fire at a
  creep that would be healed in full, and at any creep within 2 tiles of
  the room's edge unless the shot kills (DefenseProcess), so healers
  stepping in and out draw no shots.

## What would help (for the planning thread, which owns defense)

- Wall strength is the only thing that buys time against boosted squads:
  about 26 ticks for each 100,000 hits against a tier 3 pair. Being at the
  war goal before the zone walls drop triples the time.
- Use safe mode before the wall falls when the model says nothing can be
  killed, not once a vital building is at half health.

After the test the planning thread built the second point (safe mode goes
on when nothing can be killed and a wall of the line would fall within 15
ticks) and found the bot already right on defenders and guards.

## Limits of the model

The wall is one straight line with towers at a set distance behind it; no
terrain, no fatigue. Towers never run dry (10 energy a tick each is brought,
what a shot costs). Defenders stand ready at the start. The attacker's
compounds are counted, their energy cost of lab work is not.

## Level 4: 1 tower(s), spawn energy 1300, ramparts 100000 in peace, 300000 at war
| attack | cost: energy + compounds | war walls, towers 6 off | war walls, towers 12 off | war walls, towers 20 off | peace walls, no defenders yet, towers 6 off |
|---|---|---|---|---|---|
| T0 pair (wrecker, healer) | 11250 + 0 | held: left after 31 (0 close, 0 ranged) | held: left after 40 (0 close, 2 ranged) | held: left after 40 (0 close, 4 ranged) | held: left after 31 (none yet) |
| T0 four (2 wreckers, 2 healers) | 22500 + 0 | held: left after 22 (1 close, 0 ranged) | held: left after 34 (2 close, 0 ranged) | held: left after 41 (2 close, 0 ranged) | held: left after 22 (none yet) |
| T0 seven (3 wreckers, 3 healers, 1 ranged) | 39250 + 0 | held: left after 30 (2 close, 2 ranged) | held: left after 40 (3 close, 0 ranged) | held: left after 44 (3 close, 1 ranged) | held: left after 30 (none yet) |
| T0 four ranged (plain siege habit) | | held 53 ticks, 4 of 4 killed | | | held 53 ticks, 4 of 4 killed |
| T1 pair (wrecker, healer) | 10610 + 3000 | held: left after 43 (2 close, 0 ranged) | held: left after 43 (2 close, 0 ranged) | held: left after 43 (3 close, 0 ranged) | BROKEN in 78 (none yet) |
| T1 four (2 wreckers, 2 healers) | 21220 + 6000 | held: left after 41 (4 close, 0 ranged) | BROKEN in 87 (0 close, 0 ranged) | BROKEN in 83 (0 close, 0 ranged) | BROKEN in 43 (none yet) |
| T1 seven (3 wreckers, 3 healers, 1 ranged) | 37110 + 10440 | BROKEN in 62 (0 close, 0 ranged) | BROKEN in 61 (0 close, 0 ranged) | BROKEN in 59 (0 close, 0 ranged) | BROKEN in 34 (none yet) |
| T1 four ranged (plain siege habit) | | BROKEN in 419, 0 of 4 killed | | | BROKEN in 141, 0 of 4 killed |
| T2 pair (wrecker, healer) | 11280 + 3000 | BROKEN in 92 (3 close, 0 ranged) | BROKEN in 102 (0 close, 0 ranged) | BROKEN in 95 (0 close, 0 ranged) | BROKEN in 50 (none yet) |
| T2 four (2 wreckers, 2 healers) | 22560 + 6000 | BROKEN in 59 (0 close, 0 ranged) | BROKEN in 58 (0 close, 0 ranged) | BROKEN in 57 (0 close, 0 ranged) | BROKEN in 33 (none yet) |
| T2 seven (3 wreckers, 3 healers, 1 ranged) | 38870 + 10290 | BROKEN in 44 (0 close, 0 ranged) | BROKEN in 44 (0 close, 0 ranged) | BROKEN in 43 (0 close, 0 ranged) | BROKEN in 28 (none yet) |
| T2 four ranged (plain siege habit) | | BROKEN in 211, 0 of 4 killed | | | BROKEN in 72, 0 of 4 killed |
| T3 pair (wrecker, healer) | 11700 + 3000 | BROKEN in 78 (0 close, 0 ranged) | BROKEN in 75 (0 close, 0 ranged) | BROKEN in 72 (0 close, 0 ranged) | BROKEN in 40 (none yet) |
| T3 four (2 wreckers, 2 healers) | 23400 + 6000 | BROKEN in 47 (0 close, 0 ranged) | BROKEN in 46 (0 close, 0 ranged) | BROKEN in 45 (0 close, 0 ranged) | BROKEN in 29 (none yet) |
| T3 seven (3 wreckers, 3 healers, 1 ranged) | 41200 + 10500 | BROKEN in 37 (0 close, 0 ranged) | BROKEN in 36 (0 close, 0 ranged) | BROKEN in 36 (0 close, 0 ranged) | BROKEN in 26 (none yet) |
| T3 four ranged (plain siege habit) | | BROKEN in 127, 0 of 4 killed | | | BROKEN in 44, 0 of 4 killed |

Raid on a remote room (no towers): raiders against our ranged guards, both keeping their distance
- T0, 1 raider(s) against 1 guard(s): raiders win after 18 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 1200 of 1200
- T0, 1 raider(s) against 2 guard(s): raiders win after 30 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 2400 of 2400
- T0, 2 raider(s) against 2 guard(s): raiders win after 13 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 2400 of 2400
- T3, 1 raider(s) against 1 guard(s): raiders win after 10 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 1200 of 1200
- T3, 1 raider(s) against 2 guard(s): raiders win after 14 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 2400 of 2400
- T3, 2 raider(s) against 2 guard(s): raiders win after 9 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 2400 of 2400

## Level 5: 2 tower(s), spawn energy 1800, ramparts 300000 in peace, 900000 at war
| attack | cost: energy + compounds | war walls, towers 6 off | war walls, towers 12 off | war walls, towers 20 off | peace walls, no defenders yet, towers 6 off |
|---|---|---|---|---|---|
| T0 pair (wrecker, healer) | 11250 + 0 | held: left after 21 (0 close, 0 ranged) | held: left after 33 (0 close, 0 ranged) | held: left after 40 (0 close, 2 ranged) | held: left after 21 (none yet) |
| T0 four (2 wreckers, 2 healers) | 22500 + 0 | held: left after 14 (0 close, 0 ranged) | held: left after 14 (0 close, 2 ranged) | held: left after 14 (2 close, 0 ranged) | held: left after 14 (none yet) |
| T0 seven (3 wreckers, 3 healers, 1 ranged) | 39250 + 0 | held: left after 20 (0 close, 1 ranged) | held: left after 32 (0 close, 4 ranged) | held: left after 44 (3 close, 0 ranged) | held: left after 20 (none yet) |
| T0 four ranged (plain siege habit) | | held 24 ticks, 4 of 4 killed | | | held 24 ticks, 4 of 4 killed |
| T1 pair (wrecker, healer) | 10610 + 3000 | held: left after 39 (0 close, 0 ranged) | held: left after 40 (0 close, 3 ranged) | held: left after 43 (2 close, 0 ranged) | held: left after 39 (none yet) |
| T1 four (2 wreckers, 2 healers) | 21220 + 6000 | held: left after 28 (2 close, 0 ranged) | held: left after 39 (4 close, 0 ranged) | BROKEN in 216 (0 close, 0 ranged) | held: left after 28 (none yet) |
| T1 seven (3 wreckers, 3 healers, 1 ranged) | 37110 + 10440 | held: left after 38 (2 close, 1 ranged) | BROKEN in 153 (0 close, 0 ranged) | BROKEN in 141 (0 close, 0 ranged) | held: left after 38 (none yet) |
| T1 four ranged (plain siege habit) | | held 35 ticks, 4 of 4 killed | | | held 35 ticks, 4 of 4 killed |
| T2 pair (wrecker, healer) | 11280 + 3000 | BROKEN in 235 (2 close, 0 ranged) | BROKEN in 235 (3 close, 0 ranged) | BROKEN in 257 (0 close, 0 ranged) | BROKEN in 92 (none yet) |
| T2 four (2 wreckers, 2 healers) | 22560 + 6000 | BROKEN in 151 (0 close, 0 ranged) | BROKEN in 142 (0 close, 0 ranged) | BROKEN in 133 (0 close, 0 ranged) | BROKEN in 63 (none yet) |
| T2 seven (3 wreckers, 3 healers, 1 ranged) | 38870 + 10290 | BROKEN in 98 (0 close, 0 ranged) | BROKEN in 95 (0 close, 0 ranged) | BROKEN in 91 (0 close, 0 ranged) | BROKEN in 46 (none yet) |
| T2 four ranged (plain siege habit) | | BROKEN in 944, 1 of 4 killed | | | BROKEN in 319, 1 of 4 killed |
| T3 pair (wrecker, healer) | 11700 + 3000 | BROKEN in 221 (0 close, 0 ranged) | BROKEN in 202 (0 close, 0 ranged) | BROKEN in 181 (0 close, 0 ranged) | BROKEN in 87 (none yet) |
| T3 four (2 wreckers, 2 healers) | 23400 + 6000 | BROKEN in 106 (0 close, 0 ranged) | BROKEN in 102 (0 close, 0 ranged) | BROKEN in 98 (0 close, 0 ranged) | BROKEN in 49 (none yet) |
| T3 seven (3 wreckers, 3 healers, 1 ranged) | 41200 + 10500 | BROKEN in 72 (0 close, 0 ranged) | BROKEN in 71 (0 close, 0 ranged) | BROKEN in 69 (0 close, 0 ranged) | BROKEN in 37 (none yet) |
| T3 four ranged (plain siege habit) | | BROKEN in 377, 0 of 4 killed | | | BROKEN in 127, 0 of 4 killed |

Raid on a remote room (no towers): raiders against our ranged guards, both keeping their distance
- T0, 1 raider(s) against 1 guard(s): raiders win after 24 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 1800 of 1800
- T0, 1 raider(s) against 2 guard(s): raiders win after 44 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 3600 of 3600
- T0, 2 raider(s) against 2 guard(s): raiders win after 17 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 3600 of 3600
- T3, 1 raider(s) against 1 guard(s): raiders win after 12 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 1800 of 1800
- T3, 1 raider(s) against 2 guard(s): raiders win after 18 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 3600 of 3600
- T3, 2 raider(s) against 2 guard(s): raiders win after 10 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 3600 of 3600

## Level 6: 2 tower(s), spawn energy 2300, ramparts 1000000 in peace, 3000000 at war
| attack | cost: energy + compounds | war walls, towers 6 off | war walls, towers 12 off | war walls, towers 20 off | peace walls, no defenders yet, towers 6 off |
|---|---|---|---|---|---|
| T0 pair (wrecker, healer) | 11250 + 0 | held: left after 21 (0 close, 0 ranged) | held: left after 33 (0 close, 0 ranged) | held: left after 40 (0 close, 2 ranged) | held: left after 21 (none yet) |
| T0 four (2 wreckers, 2 healers) | 22500 + 0 | held: left after 14 (0 close, 0 ranged) | held: left after 14 (0 close, 2 ranged) | held: left after 14 (2 close, 0 ranged) | held: left after 14 (none yet) |
| T0 seven (3 wreckers, 3 healers, 1 ranged) | 39250 + 0 | held: left after 20 (0 close, 1 ranged) | held: left after 32 (0 close, 4 ranged) | held: left after 44 (3 close, 0 ranged) | held: left after 20 (none yet) |
| T0 four ranged (plain siege habit) | | held 24 ticks, 4 of 4 killed | | | held 24 ticks, 4 of 4 killed |
| T1 pair (wrecker, healer) | 10610 + 3000 | held: left after 39 (0 close, 0 ranged) | held: left after 40 (0 close, 3 ranged) | held: left after 43 (2 close, 0 ranged) | held: left after 39 (none yet) |
| T1 four (2 wreckers, 2 healers) | 21220 + 6000 | held: left after 28 (2 close, 0 ranged) | held: left after 39 (4 close, 0 ranged) | BROKEN in 672 (0 close, 0 ranged) | held: left after 28 (none yet) |
| T1 seven (3 wreckers, 3 healers, 1 ranged) | 37110 + 10440 | held: left after 38 (3 close, 1 ranged) | BROKEN in 462 (0 close, 0 ranged) | BROKEN in 424 (0 close, 0 ranged) | held: left after 38 (none yet) |
| T1 four ranged (plain siege habit) | | held 35 ticks, 4 of 4 killed | | | held 35 ticks, 4 of 4 killed |
| T2 pair (wrecker, healer) | 11280 + 3000 | BROKEN in 735 (2 close, 0 ranged) | BROKEN in 735 (3 close, 0 ranged) | BROKEN in 810 (0 close, 0 ranged) | BROKEN in 259 (none yet) |
| T2 four (2 wreckers, 2 healers) | 22560 + 6000 | BROKEN in 456 (0 close, 0 ranged) | BROKEN in 428 (0 close, 0 ranged) | BROKEN in 395 (0 close, 0 ranged) | BROKEN in 165 (none yet) |
| T2 seven (3 wreckers, 3 healers, 1 ranged) | 38870 + 10290 | BROKEN in 280 (0 close, 0 ranged) | BROKEN in 269 (0 close, 0 ranged) | BROKEN in 257 (0 close, 0 ranged) | BROKEN in 106 (none yet) |
| T2 four ranged (plain siege habit) | | held 1500 ticks, 1 of 4 killed | | | BROKEN in 1048, 1 of 4 killed |
| T3 pair (wrecker, healer) | 11700 + 3000 | BROKEN in 690 (0 close, 0 ranged) | BROKEN in 625 (0 close, 0 ranged) | BROKEN in 556 (0 close, 0 ranged) | BROKEN in 244 (none yet) |
| T3 four (2 wreckers, 2 healers) | 23400 + 6000 | BROKEN in 306 (0 close, 0 ranged) | BROKEN in 294 (0 close, 0 ranged) | BROKEN in 279 (0 close, 0 ranged) | BROKEN in 115 (none yet) |
| T3 seven (3 wreckers, 3 healers, 1 ranged) | 41200 + 10500 | BROKEN in 194 (0 close, 0 ranged) | BROKEN in 189 (0 close, 0 ranged) | BROKEN in 183 (0 close, 0 ranged) | BROKEN in 78 (none yet) |
| T3 four ranged (plain siege habit) | | BROKEN in 1252, 0 of 4 killed | | | BROKEN in 419, 0 of 4 killed |

Raid on a remote room (no towers): raiders against our ranged guards, both keeping their distance
- T0, 1 raider(s) against 1 guard(s): raiders win after 26 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 2000 of 2000
- T0, 1 raider(s) against 2 guard(s): raiders win after 50 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 4000 of 4000
- T0, 2 raider(s) against 2 guard(s): raiders win after 18 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 4000 of 4000
- T3, 1 raider(s) against 1 guard(s): raiders win after 12 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 2000 of 2000
- T3, 1 raider(s) against 2 guard(s): raiders win after 18 ticks; raiders left 1, lost 0 energy of creeps; guards left 0, lost 4000 of 4000
- T3, 2 raider(s) against 2 guard(s): raiders win after 10 ticks; raiders left 2, lost 0 energy of creeps; guards left 0, lost 4000 of 4000
