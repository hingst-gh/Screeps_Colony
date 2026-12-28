# 0225: The chase count waits for the chase, and a room with storage keeps a second hauler

Two faults from the live check at tick 75835840.

## 1. A guard was counted as beaten while still walking up

W29S23: a guard entered at 75835519 against one Invader (1 RANGED_ATTACK, 1 WORK, 1 ATTACK). At 75835531, twelve ticks later, the rule of change 0223 wrote "cannot get beside its target ... losing 2 hit points a tick" and counted a fight lost. One tick later the two stood side by side, and at 75835535 the Invader was dead. A second guard (1,330 energy) was ordered for nothing, and the room's Invader was noted as having killed a guard.

The twelve ticks began when the guard first saw its target, so they held the walk across the room.

- **The count now runs only while the target is within shooting range (3 tiles) and no nearer than when the count began.** Out of range, or with the gap closing, it starts again.
- **And only when the shooting would kill the guard before old age does.** Two hit points a tick is no lost fight.

The false note needs no clearing by hand: a room's losses are forgotten as soon as the room is quiet.

## 2. One hauler for a whole level 5 room

W29S22, about 325 ticks from 75834975: one home hauler. The source container at 19,6 stood full at 2,000, the upgraders' container at 0, an upgrader stood empty, and upgrading fell from about 21 points a tick to between 1 and 10. The spawn was free half the time.

No order came late. The count for that room is one hauler (one source is taken by its link; the other and the upgraders' container come to 484 of one hauler's 800 a round). The second one seen before was the spare the backlog rule adds, and that rule waits for 1,000 energy on the ground.

- **A room with storage never stands on one hauler.** Where the count comes to one, a small second (four sets, 600 energy) is kept. This rule existed from 2,300 spawn capacity; it now holds for every room with storage. The count covers sources and upgraders, not the refilling of spawn, extensions and towers, and one creep cannot be at both ends of the room.
- **A source container full to the brim counts as a backlog at once**, while somebody waits for energy and no hauler is free.

## What it costs

A small hauler: 600 energy and 36 spawn ticks per 1,500 ticks, in rooms that had one hauler.

## Files

- `src/processes/colony/GuardProcess.ts`, `types/memory.d.ts`: the chase count
- `src/processes/colony/HaulingProcess.ts`: small second hauler, full container
- `test/defense/GuardLoss.test.ts`, `test/colony/HaulerSpare.test.ts`

Not yet seen live.
