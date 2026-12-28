# 0211 Siege: nobody goes through a gap while it is being widened

## Why

The practice match of change 0210 showed the widening itself working:
after the first tile fell the wreckers went to work on the tile beside
it. But the ranged fighter went through the open tile alone, after an
armed creep six tiles inside. The towers shot it down to a fifth, it
came back as far as the gap tile and died there with every healer two
tiles away. The squad left: eight of nine home.

The fighter is told to walk up to a creep in the open near the wall. An
unbroken wall stops that walk. A gap does not.

## What changed

While the wall beside a gap is being broken, any order to move more
than two tiles away from the squad's places at that wall is dropped.
Shooting and healing go on. Once the gap is wide the squad goes through
together, as before.

## Checked

A unit test of the rule. 987 tests pass; the stress tables are
unchanged with no creep lost.

## Not known yet

Whether the level 5 practice match is now won. In the last one the
second tile needed about 85 ticks and the defender built the first one
back at about 1,000 hits a tick, slower than one wrecker breaks.
