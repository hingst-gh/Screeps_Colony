# 0169: The siege squad keeps the meeting room's door free, and rests out of a rampart's reach

## Why

The Sim Lab replayed PR 277 with the defender's safe modes set to zero.

1. **Level 4 room.** The squad broke the wall, lost a creep, and for the first time chose to go in again ("pulled back to heal next door"). It never did. The creeps that left first stopped on the first tiles inside the meeting room. The last two found those tiles taken, stood on the border tile, and were carried back into the target room, out again, and so on for 900 ticks. A squad counts as met only when every creep is in the room, so it gave up and went home.
2. **Level 6 room.** The ranged fighter did step away from the rampart with the defender in it, was healed, and walked straight back, every twelve ticks. Later a second defender stepped into the rampart being broken. A wrecker that stepped back to be healed was sent to a tile beside the healers that both defenders could reach, and died there.

## What changed

- `SiegeProcess.clearDoor`: a squad creep seen on the meeting room's border tile twice within 6 ticks is one that cannot get in. Mates resting within 4 tiles of it, and less than 4 tiles from the border, walk on into the room. A creep that simply walks in is on the border tile once, so a squad that meets without trouble stands as before.
- `SquadBrain`: a ranged fighter struck from a rampart keeps out of the reach of defenders standing in ramparts for as long as one stands there (`wary` in the squad's memory), not only for the tick it was hit.
- `SquadBrain`: a wrecker that steps back to be healed, or closes up to its healers, takes a tile out of such a defender's reach where one is free.

## Tried and dropped

- "A creep under 40% of its health and still losing sends the squad out." It cost a creep in the test with a boosted squad under six towers: walking out under that fire is worse than standing in the healing.
- Having every waiting creep stand 5 tiles inside the meeting room. One changed step before going in was enough to make the two-ring test's squad pull back, so the rule now acts only when a creep is really shut out.

## Checks

- New test for the door (once on the border: nobody moves; back again three ticks later: only the mate in the doorway moves).
- The ranged fighter's test now also checks it stays away after being healed, and returns once the defender is gone.
- Siege tests: 136 pass. Stress sets: 24 of 48 rooms taken, none lost, same ticks as before.

## Limits

- At level 6 two melee defenders in the ramparts and two towers do more than this unboosted squad heals on a wrecker at the wall. That is the defence working; the squad leaving there is right.
- Not yet replayed in the Sim Lab.
