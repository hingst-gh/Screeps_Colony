# 0251: Close fighters at the wall share one enemy

## What was seen

The Sim Lab tested a notched rampart line (an extra rampart in front
of two of every three line tiles, so an attacker in a notch has up to
five ramparts beside it). The owner's aim was five defenders on one
wall-breaker. On the recordings our defenders still fought one at a
time: one striker on an attacker in 608 frames, two in 57, three in 23.

## Cause

Every rampart of ours without a building under it is a post, so the
posts were there. But each defender took the enemy nearest to itself
and then the free post nearest that enemy. Nothing made two defenders
choose the same enemy, so with several attackers side by side each got
its own.

## What changed

`SiegePlan.rally` names one enemy for all close fighters: the towers'
mark if there is one, else the wall-breaker (then any armed enemy) with
the most free ramparts right beside it, two at least, then the most
hurt. The choice is kept while it still has two (`state.rally`). Close
fighters take the ramparts beside it first and strike it first. With
no such enemy each takes its nearest as before. Ranged defenders, the
towers and every rampart are unchanged.

## How it was checked

- Our simulator: three fighters facing three wreckers end beside one
  of them; without the rule one each. Whole suite passed, 1,033 tests.
- Sim Lab, 14 matches against the commit before (level 5, two towers,
  a boosted squad of 9 that never retreats, seeds 7 to 9). Notched,
  seed 7: three strikers on one attacker in 119 frames against 22, two
  in 535 against 55, the wall held 516 ticks against 337. Kills rose or
  stayed equal in five of six walled matches (one fell from 5 to 4),
  melee damage on killed attackers rose in four of six. Notched seed 8
  went the other way on the wall: a hostile got inside after 575 ticks
  where none did before. Today's wall: identical.
- About 3 close fighters were alive in most matches, so three on one
  attacker is the ceiling seen. Five needs more spawns.

## Left open

Once the wall-breakers are dead and a ranged attacker with its healers
sits behind the line, the fighters wait by the spawn and tower (an
older rule) and strike nothing for as long as it stays. That squad can
break nothing and our fighters cannot kill through its healing, so it
is left as it is.
