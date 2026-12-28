# 0208 Siege: no gathering inside the gap under heavy fire

## Why

Change 0207 made the squad gather inside a fallen wall's gap before it
walks on. The practice match against our own level 5 room showed it
going wrong. The gap is one tile wide, so creeps come through one a
tick. The gathering ground lay four tiles inside, under 750 to 990
damage a tick. The first wrecker through walked there alone, its
healers still outside mending 100 to 500 a tick at range, and it died.
Eight came home. Before 0207 all nine did.

## What changed

Before anybody goes in to gather, the tower fire on the gathering
ground is compared with what the healers mend at range from outside (a
third of their touch healing: 500 for five healers). Where the towers
do more, the squad does not gather. The walk is judged as a file, as
before 0207, and where that cannot be healed the squad goes home whole
without entering the gap. The siege says so: "no gathering inside the
gap at X,Y: the towers do N a tick there and the 5 healers mend 500
from outside".

Gathering still happens where the fire is light, such as an outer wall
far from the towers.

## Checked

A new test with a fed tower eight tiles from the gap: the squad does
not gather, says why, and loses nobody. It fails without the rule. The
gathering test of 0207 still passes.

## Not known yet

This makes the level 5 practice match safe again, not won. Winning it
needs the squad through the wall together, which a one-tile gap does
not allow under fire. The next idea is to break a gap two or three
tiles wide before anyone goes through.
