# 0141: Squad bodies cut to the fight

## Why

The owner asked to mix and match bodies as well as the team. Note 0140
chose which kinds go, but every creep was the largest the room could
make. A large room answered one small Invader with a 3,540-energy guard.

## What changed

- **A fourth kind: the close fighter** (1 ATTACK, 1 MOVE a set, 130
  energy). It gives the most damage for the energy, a different ratio
  from the guard's 3 ATTACK to 1 RANGED_ATTACK.
- **Sizes.** A squad body is now a number of sets, from one up to what
  the room makes, not always the most.
- **TOUGH.** Any squad body can carry TOUGH in front with a MOVE each at
  the back (60 energy for 200 hit points). `Bodies.build` and spawn
  wishes take a `tough` count.
- **How the bot chooses** (`SquadPlan.choose`, `SquadPlan.trim`). As
  before it first finds the cheapest mix that wins with full-size
  bodies. Then it cuts that squad down: the fewest sets of each kind
  that still win (found by halving), and one more set of a close
  fighter or guard swapped for TOUGH where that still wins. Then it
  looks at other mixes with no more creeps that could come out cheaper
  once cut down, and takes the cheapest.
- **A margin.** Cut-down bodies must win against a harder group: 1.5
  times the hit points seen and 1.25 times the fighting parts. The
  healing rule is stricter too: a squad's damage must exceed all the
  group's healing by 30% (was 10%).
- **By hand.** `squad("ROOM", guards, ranged, healers, fighters)`, or
  with bodies `squad("ROOM", { guard: [2, 3, 4], healer: 1 })`: how
  many, sets, TOUGH.

## What it means in numbers (battle model)

- One small ranged Invader, any room from 550 capacity: one close
  fighter of 2 sets with 2 TOUGH, 380 energy (a full guard: 590 to
  3,540).
- The healer group seen next door (25 HEAL): two close fighters of 7
  sets, 1,820 energy, from a 1,300 room (was two guards, 2,360).

## Cost in CPU

At most 40 model fights to find a winner, 16 to cut it down and 30 to
check other mixes, once per group and room per 100 ticks. In the test
runs a whole choice took 1 to 25 ms.

## Limits

- All creeps of one kind in a squad share one body.
- TOUGH is only tried on close fighters and guards, and without boosts
  it is plain hit points.
- The model is open ground; the margin is there because real fights are
  messier. Not yet seen live.
