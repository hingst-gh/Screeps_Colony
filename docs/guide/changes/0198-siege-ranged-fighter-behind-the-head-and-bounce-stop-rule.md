# 0198 Siege: the ranged fighter stays behind the head, and bouncing stops when it loses

## Why

Two faults from the next self-play run (a level 8 home, our own bot
besieging our own level 5 and level 6 rooms).

1. The column from change 0196 reached the wall, but the squad still
   left without a blow struck. When the wreckers stall for a few ticks,
   nobody waits for them any longer. The ranged fighter then walked
   three tiles ahead of the leading wrecker, both towers fired on it
   alone with the healers out of reach, and the squad was called off one
   tick after the first wrecker arrived.
2. After that the siege bounced a creep on the border for 5,000 ticks.
   The towers spent about 18,800 energy on it and we spent about
   113,700: six of ours for each one of theirs. The plan had promised
   3.3 to 1 in our favour, on the assumption that a bouncer outlives
   the fire. The bouncers were killed instead, and nothing checked.

## What changed

- While the squad walks as a column or closes up around a struck creep,
  a ranged fighter is never nearer to the wall than the leading
  wrecker. It waits and shoots from where it stands. On open ground it
  already waited.
- Border bouncing counts the bouncers that die with life left. After
  two, if the towers have spent less than 1.5 times what those bouncers
  cost (`SIEGE_ATTRITION_RATIO`), the bounce ends with the reason
  "wearing down costs more than it takes" and is not tried again at
  that room for 20,000 ticks. The siege goes on by its other means.

## Checked

- New test: a stalled column, ranged fighter ahead of the wreckers. It
  gets no order to walk on. Without the rule it walks to the wall.
- New test: something kills every bouncer on arrival. The bounce stops
  after at most four bouncers and does not start again.
- The passage test now measures work at the wall from the wall's hits
  at entry (its earlier measure was true from the first tick).
- 970 tests pass. Stress tables unchanged: 23 of 48 rooms, no creep
  lost.

## Not known yet

Whether the squad now breaks the level 5 and 6 walls in self-play. The
Sim Lab plays both matches again on this commit.
