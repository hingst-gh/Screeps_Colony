# 0143: One squad from two colonies

## Why

Until now one colony answered a group alone. A sister colony could only
take the whole job over. Two rooms next to the same trouble each have a
spawn and energy: used together, the squad stands in half the time.

## What changed

- **Sharing** (`src/defense/GuardPool.ts`, `GuardProcess`). The colony
  that answers a group plans the squad as before. If the squad has two
  or more creeps and a colony of ours within three rooms of the place
  has a spawn and is not under threat, the creeps are shared out turn
  about, dearest first. The sister only gets bodies her spawn can make.
  The plan is written to `colony.guardShare`, and the sister's guard
  process makes her part.
- **Larger squads.** Where no squad of six wins and a sister can help,
  squads of seven to twelve are tried.
- **Arriving together.** Nobody leaves until the whole squad stands,
  counted over both colonies. From that tick the part with the longer
  way leaves first, the other 50 ticks later per room of difference.
- **If the sister does not deliver** within 600 ticks, the planning
  colony makes the whole squad and does not ask her again for 1,500.
- **Less work during a fight.** The squad chosen for a group was worked
  out anew every tick as enemies lost hit points (up to 86 model fights
  a tick). Now it is kept while the group only gets weaker.
- A guard at home whose room has nothing known in it any more stays
  home instead of walking there.

## Tested

In the two-colony simulator: a group between two level 4 colonies gets
one creep from each, neither leaves before both stand, and both are in
the room together.

## Limits

- One sister at most.
- The timing uses the straight-line count of rooms, not the real path.
- A room's worth is still reckoned once, not per colony. Not yet seen
  live.
