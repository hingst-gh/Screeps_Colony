# 0092: A siege squad going in a second time no longer stands still

Nothing changes in the live bot: the siege code runs only after the owner
names a target with `besiege("ROOM")`.

## What was wrong

A stress run played a room with a ring of ramparts, one fed tower, and a
melee fighter who shows itself only when our wreckers reach the wall. The
squad pulled back, healed next door, was joined by more creeps and went
in again, as designed. Two faults showed on that second entry.

1. **The squad stood still inside the room for over 500 ticks.** Change
   88 made a wrecker wait for a healer close to it. Here the healer was
   ahead of the wrecker, and healers wait for the last wrecker. Each
   waited for the other, under tower fire, until the squad grew old and
   left. Cost of that siege: 72,650 energy for nothing.
2. **The creep that blocks the safe mode stayed behind** at the controller
   when the squad walked out. Alone in the room it was the tower's only
   target and died.

## What changed

- A wrecker waits only for a healer that is behind it on the way to the
  wall. A healer that is ahead is caught up with.
- The blocking creep walks out with the squad whenever the squad pulls
  back or leaves, waits next door, and goes back in with it.

## Checked

- New test: that room is taken on the second entry in about 1,600 ticks,
  and no creep of ours is killed. It fails without either fix.
- The earlier stress tables come out the same or better; all tests pass.
