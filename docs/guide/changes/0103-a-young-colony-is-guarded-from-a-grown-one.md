# 0103: A young colony is guarded from a grown one

## What was seen live
One Invader (1 ATTACK, 1 RANGED_ATTACK, 1 WORK, 2 TOUGH, boosted) stood
in the new colony W29S24 for 400 ticks. The colony's 300-energy spawn
made nine defenders one after another and lost them all, with four
pioneers and two miners. 1,950 energy went into those defenders.

## What changed
A room of ours with no tower and under 550 spawn capacity counts as
unable to defend itself (`GuardPlan.helpless`).
- A grown colony within 4 rooms sends guards there, sized for the
  Invaders in sight with their boosts counted from the game's BOOSTS
  table (`GuardPlan.group`, `GuardProcess`). Too strong for two guards:
  none are sent and `explain("Guard ROOM")` says so.
- Such a room makes no defenders of its own while another room of ours
  has 550 spawn capacity (`DefenseProcess`); it logs that once.
- Its workers step away from a fighter at twice the usual distance (10
  tiles instead of 5).
- Safe mode is not used for this: a young colony has one, and an
  Invader is not worth it.

## Not changed
The first room of an account, with no other room to help, defends
itself as before.

## Tests
`test/defense/GuardPlan.test.ts`: "a young colony that cannot defend
itself". Not seen live yet.
