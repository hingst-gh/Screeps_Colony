# 0241: A squad has gathered when its members stand together

## What was seen

Tick 75881400, two Invaders in W29S25. W29S24 planned a squad of two and W29S22 made one of them. Both staged in W29S24, as planned. The first guard stood ready at 25,29 from 75881548. The second came through W29S23 and stepped into W29S24 at 43,1 at 75881635. The first set off, went into W29S25 at 75881669, 16 ticks ahead of the second, and fell from 2,400 hits to 940 before the second was near. Both won.

## Cause

A squad sets off when all its members are "forward". A member counted as forward as soon as it was in the staging room, however far from the others. The wait just inside the target room's door did not help: it is skipped when an enemy is within 6 tiles, and the Invaders stood there.

## What changed

- Members that stage in the same room count as gathered only within 3 tiles (`GUARD_GATHER_RANGE`) of the first of them there (the one whose name sorts first).
- A member waiting in the staging room walks up to that first one instead of stopping where it came in.

Members that stage in different rooms (each on its own way to the target) are timed as before.

## What to watch

- The next squad of two or more: ticks between its members entering the target room (path.py), and whether a squad of unlike bodies stops and starts on the way from the staging spot to the exit.

## Tests

- `test/defense/GuardPool.test.ts`: "sets off from a shared staging room only when both stand together" (31 tiles apart without the fix).
