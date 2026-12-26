# 0145: Boosted squads for rooms outside

## Why

The squad chooser (notes 0140 to 0144) picks kinds, numbers, sizes and
part order, but every body was plain. The labs could already boost
upgraders and the home room's own defenders. A boosted part does two to
four times the work of a plain one, so with compounds in store a room
can win a fight outside that no plain squad of its size wins, or win it
with fewer creeps. None of our rooms has labs yet: this is built ahead.

## What changed

- **What the labs can spare.** Each time a squad is chosen, a colony
  with labs and storage (and no enemy at home) lists, for ATTACK,
  RANGED_ATTACK, HEAL and TOUGH, the strongest compound it holds beyond
  `SQUAD_BOOST_RESERVE` (600, kept for the home room's own defenders)
  and beyond what creeps already waiting at the labs were promised.
- **Two searches, the cheaper winner goes.** `SquadPlan.choose` looks
  once with plain bodies as before and once with boosted ones, in the
  same battle model: a boosted part counts 2, 3 or 4 times by tier, and
  boosted TOUGH lets 0.7, 0.5 or 0.3 of the damage through. A boosted
  body is cut down to the fight like any other.
- **Compounds are not free.** A squad's cost is its bodies' energy plus
  its compounds at `SQUAD_BOOST_WORTH` (2, 4 or 8 energy a unit by
  tier) plus the labs' 20 energy a part. So a boosted squad goes when
  no plain one wins, or when it saves more energy than its compounds
  are reckoned to be worth. The spawn is still asked only for the
  energy price of the body.
- **Only what is in store.** A boost takes 30 of the compound a part. A
  squad that needs more than can be spared is skipped.
- **At the labs before gathering.** A new creep of a boosted squad asks
  the labs (the same door the upgraders and defenders use) and stands
  there until boosted. Only then does it count as standing, so the
  squad leaves together and boosted. If the labs cannot do it within
  the usual 300 ticks, the creep goes as it is and squads from that
  room are chosen without boosts for `SQUAD_BOOST_RETRY_TICKS` (1,500).
- **One colony.** A boosted squad is not shared with a sister colony:
  it is made beside the labs that boost it.

## Measured in the battle model

| Group | Room | Plain | With top-tier compounds |
| --- | --- | --- | --- |
| Four healers (25 HEAL), 1 ATTACK, 1 RANGED_ATTACK | 800 capacity | 1 guard, 2 close fighters, 1,890 energy | 1 close fighter of 4 sets with 120 XUH2O, reckoned 1,560 (600 energy of body) |
| Three raiders of 20 RANGED_ATTACK, 10 HEAL | 1,300 capacity | no squad of six wins | 1 close fighter and 2 ranged guards, 300 XUH2O and 360 XKHO2 |
| One small Invader | 5,600 capacity | 1 small close fighter, 250 energy | the same, plain: boosting it would cost more |

## Where to look

- `src/combat/SquadPlan.ts`: `SquadBoosts`, `full(capacity, boosts)`,
  `compounds`, `compoundsOf`, `stocked`, `worth`, `unit`, and `choose`
  with its last argument.
- `src/processes/colony/GuardProcess.ts`: what the labs can spare, and
  the stop at the labs.
- `src/config/Tuning.ts`: `SQUAD_BOOST_WORTH`, `SQUAD_BOOST_RESERVE`,
  `SQUAD_BOOST_RETRY_TICKS`.
- Tests: `test/combat/SquadPlan.test.ts` ("boosted squads"),
  `test/defense/GuardBoost.test.ts`.

## Limits

- What a compound is worth in energy is a set figure, not a market
  price or what it cost us to make.
- MOVE is not boosted, and a hand-set `squad()` is not boosted.
- The simulator cannot boost a creep's parts, so the test shows the
  walk to the labs and the order of events, not the stronger fight.
  That rests on the battle model.
- Nothing makes compounds for squads on purpose; it uses what is there.
