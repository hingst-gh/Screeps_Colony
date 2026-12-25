# Change 84: upgraders take energy while they work; no more of them than the links feed

Live at once for the first part (any room with a controller container
or link), from level 5 for the second.

## What was wrong

Found in the same simulated runs as change 80.

- A standard upgrader has 15 WORK and one CARRY. It fetched energy as
  a task of its own, so every fourth tick its WORK parts did nothing.
  At level 8, where one upgrader is all the game allows, the room put
  9.4 energy a tick into the controller instead of 15.
- With storage well filled at level 6, seven standard upgraders (105
  WORK) stood at the controller, but the links brought only 34 energy
  a tick. They used a third of their ticks. Each costs 1,600 energy
  and 51 ticks of the spawn every 1,500 ticks.

## What changed

- A standard upgrader beside its container or link takes energy in
  the same tick as it upgrades, when it holds less than two ticks'
  worth. The game allows both at once.
- Fed through links, standard upgraders are made only in the number
  the pair of links can keep working: 776 energy per send, one send
  per tile of distance plus 2 ticks, over one upgrader's WORK parts,
  rounded, at least one. What storage holds beyond that still goes to
  excess upgraders, who fetch for themselves.

Measured in the simulator: level 8 now 15.0 a tick (was 9.4). Level 6
with a full storage: two standard upgraders instead of seven, and 40.7
a tick into the controller in all (was 38).

## Limits

- The estimate takes one pair of links 21 tiles apart as it found
  them; a link at a source that sends straight to the controller adds
  a little that is not counted.
- A standard upgrader that always works now spends its full 15 a tick,
  so a room with little income reaches the bottom of its reserve
  sooner than before.

## Where

`UpgradeProcess` (top-up in the upgraders' loop, `linkFed`),
`UpgradePlan.linkFed`, `Tuning.LINK_LOAD_TICKS`, tests in
`test/colony/Carrying.test.ts` and `test/upgrade/UpgradePlan.test.ts`.
