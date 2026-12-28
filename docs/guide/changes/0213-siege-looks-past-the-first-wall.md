# 0213 Siege: the planner looks past the first wall, and counts boosts on the walk

## Why

Against our own level 5 room the squad broke the first wall and came
home, five times, at about 54,000 energy a try. The wall can be broken.
What lies behind it cannot be reached. The planner only ever asked the
first question.

## Worked out first: can any squad win there?

The room has two towers and its defenders. On the walk from the first
wall to the next the towers do up to 1,200 a tick. At the far wall the
squad's own reckoning was 1,950 a tick, towers and defenders together.

**Without boosts, no.** A healer mends 300 beside a creep and 100 from a
distance. Three healers fit beside a wrecker at a wall, so about 900
plus 100 for each healer further off. Covering 1,950 would take three
beside and eleven more behind: a squad of some eighteen bodies of fifty
parts, which three spawns cannot make before the first one is old, and
not from spare spawn time. Walking in formation does not change that
sum.

**With boosts, yes on paper, from the lowest tier.** Tier 1 doubles a
healer to 600 beside and cuts what boosted TOUGH parts take to 70%:
1,950 becomes about 1,365 against 1,800 from three healers beside. On
the walk 1,200 becomes 840 against 1,200 from two healers in file.
Tiers 2 and 3 have more to spare.

## What changed

- Before a squad is made the planner takes the first wall away in its
  head and judges the walk from there to the next thing to break, with
  the bodies and boosts the squad would have. If that walk cannot be
  healed it says so: "the wall at X,Y can be broken, but not what lies
  behind it: ..." and makes no squad. As with every refusal it then
  tries tiers 1 to 3 where the home's labs are ready and stocked, and
  falls back to the cheaper tactics (drain, outposts) where they apply.
- The walk judgement now counts boosts (stronger healing, TOUGH) and the
  shots of defenders seen there. Until now it used bare-body healing
  even for a boosted squad.

Nothing changes at home.

## Checked

A test in the simulated world: two fed towers behind a far outer wall;
no wrecker is made and the reason is given. Unit tests: the same walk
is refused bare and allowed at tier 1; defenders' shots count. 989
tests pass.

## Not known yet

Whether a boosted squad wins the practice match. That needs labs and
compounds in the practice home. And the formation walk is still not
built; on paper a tier 1 squad has the healing even in file, but the
last practice match showed the rear creep left behind on the way out.
