# 0224 Siege: five healers for a boosted squad that walks on

## Why

Against our level 5 practice room a boosted squad of three wreckers,
three healers and a ranged fighter took the room three times in
fourteen runs. Changes 0220 to 0222 put the file in better order, and
each one moved the death to whichever creep was then furthest from the
healers: the last one in, the last one out, then the first one out.
The struck creep had one healer beside it at best, 400 to 600 a tick
against 750 to 1,170. Three healers do not cover a file of seven.

## What changes

- **Two more healers.** A boosted squad that has to walk on from the
  first wall to the next thing to break takes five healers in place of
  three (`SIEGE_WALK_SPARE_HEALERS` 2). The healers were counted for
  standing at a wall; the walk is where creeps were lost.
- **No gathering out of the healers' reach.** With five healers the
  old sum said healing from outside the gap covered the towers, so the
  squad chose to gather on ground four tiles past the gap. Nobody
  outside reaches that far; one wrecker went in alone and the squad
  went home. Ground under fire more than two tiles from the gap is now
  no place to gather (`SIEGE_MUSTER_REACH`), and the squad goes through
  in file as before.
- **A strict order out for a boosted squad.** No healer steps toward
  the way out while a creep that cannot heal is as far from it or
  further, and no such creep gets more than one tile ahead of every
  healer (`SIEGE_WAY_OUT_REACH`). Healers queued at the way out count
  as arrived together; five of them had blocked the gap in front of
  the last wrecker.

## What the practice runs say

Same two seeds, with and without labs filled beforehand:

| | Change 0220 | 0221 | 0222 | This change |
|---|---|---|---|---|
| Room taken | 0 of 4 | 1 of 4 | 1 of 4 | 2 of 4 |

One of the two wins took all four targets on a single entry. On one
seed nobody was struck on the walk in. The nine creeps were made and
boosted in every run and marched at about the same tick as the seven
did; the squad cost 55,000 to 59,000 energy in the wins.

## What it does not do

What is still lost is single creeps away from the group: a healer that
walked off east alone, a wrecker that stood still and never followed,
the fighter standing apart at the spawn, and once a pull back from
deep inside in which the squad split into two halves and two wreckers
died between them. Six and five creeps were lost in the two runs that
failed.

The strict order out is for boosted squads only. Two battle-model
tests of unboosted squads lose a creep with it.

## Tests

The way-out test now runs with nine creeps: nobody dies and the weakest
stays at 71% of its hits (36% before change 0222). The practice-room
tests pass with the larger squad.

No siege runs on the live bot; nothing changes there until a room is
named with `besiege`.
