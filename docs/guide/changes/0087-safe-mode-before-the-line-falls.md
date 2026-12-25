# 0087 Safe mode before the rampart line falls

## Why

The power thread played attacks on our rooms at levels 4 to 6 in the
battle model (docs/guide/attack-test-levels-4-6.md). The worst result: a
pair with tier 2 or 3 boosts and one wall-breaker opens a level 4 wall in
40 to 78 ticks and loses nothing. No defender the room can make hurts
it. Safe mode was only used once an attacker stood within 4 tiles of a
spawn, tower or storage, or one of those was half gone: by then the wall
was down, and it stays down when safe mode ends.

## What changed

- `SiegePlan.safeMode` has a fourth case: the towers cannot hold (threat
  level 3), the battle model found no mix of defenders that kills the
  force, and a rampart of the line would fall within
  `SAFE_MODE_BREACH_TICKS` (15).
- `DefenseProcess.breach` measures it: the weakest line rampart an
  attacker can reach, and how many hits it lost since the tick before
  (our repairs counted). No loss, no answer.

## What was looked at and left alone

- Ordering defenders that only out-damage the squad's healing: in the
  model no mix of up to 6 defenders took a tier 1 four under 97% of its
  health with the tower 12 or more tiles off. Nothing to order. Tower
  distance to the line (note 0077) and wall hits are what help.
- Guards against a strong raider in a remote room: `GuardPlan.needed`
  already answers 0 for the test's raider, so none are sent.

## Limits

Safe mode is still one room at a time with a long cooldown; a second
attack inside the cooldown meets only the wall. A force the model has us
beat is fought, not shut out.

## Not seen live yet

Needs a boosted attack on a room of ours.

## Added the same night

The case also applies when the model does find defenders that win but
they are not standing in the room yet: a plain squad of seven opens a
level 4 wall at its peace-time strength in about 50 ticks, and one
defender takes over 100 to make.
