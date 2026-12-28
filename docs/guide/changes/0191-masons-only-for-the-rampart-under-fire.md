# 0191: Masons only for the rampart under fire

## What was seen

Fifth Sim Lab replay, on change 0190. The line held again, the spawns stayed full (12,900 at every sample), three masons were alive throughout, and towers were under 500 for 56 ticks in all. The rampart under fire lost 300 to 700 a tick under one wave; at that rate it takes about 14,000 ticks to fall, against 2,700 at the start of the day.

The cost was 112 energy a tick: storage went from 598,000 to 39,000 in 5,000 ticks. About half of that was not spent on the wall under fire. When the enemy left the top wall for the bottom one, the masons and builders went on raising three ramparts inside the base from 3.0 to 4.1 million, at up to 78 WORK between them.

## What changed

- With an armed enemy in the room, a mason mends only a rampart under fire. With none in its reach it waits.
- Masons are asked for only while an armed enemy stands within 3 tiles of one of our ramparts, not whenever one is in the room.

Ordinary builders keep their rule: under siege they mend the lowest rampart.

## Where this stands

Against a boosted squad that nothing unboosted can hurt, the room now trades energy for time at about the enemy's own cost, and stops when storage is down to 15,000. Safe mode, boosted defenders and help from other rooms are what end such a siege; this buys the time for them.

## Tests

`test/colony/Siege.test.ts`: the mason test also checks that a mason raises no other rampart while the enemy stands away from the wall.
