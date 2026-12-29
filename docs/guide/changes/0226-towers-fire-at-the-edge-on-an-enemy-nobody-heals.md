# 0226: Towers fire at the room's edge on an enemy nobody can heal

## What was seen

W26S21, ticks 75836771 to 75838270. One Invader (16 TOUGH, 25 MOVE, 3 RANGED_ATTACK, 4 WORK, 2 ATTACK, boosted, no HEAL) came in at 8,1, stayed on that exit tile and broke at the rampart at 9,2 until it died of old age 1,500 ticks later, at full health the whole time. The towers never fired. The Defense process itself said they would do 294 damage a tick: about 17 ticks to kill it.

The room stood at threat 2 for all of it and 300 ticks more. Controller progress was 2,100 in those 1,500 ticks against about 35,000 usual; storage went from 50,139 to 12,733; all remote crews and the upgraders were gone.

The cause: towers did not shoot any creep within 2 tiles of the room's edge unless the shot killed it. The rule is there for an enemy that steps out and is healed over the border. This one had no HEAL part, no healer, and never left.

## What changed

- **The edge rule now holds only for an enemy that can be healed:** it has HEAL parts, a creep with HEAL parts is in the room, or it has been seen to come back with more hit points than it left with while no healer was in the room (so somebody mends it out of sight). Any other is shot at the edge like anywhere else.
- **A dead enemy is forgotten at once.** One that vanished on the border was counted as waiting outside for 300 ticks. Not any more when its tombstone lies in the room, when its life had run out, or when the towers' last volley was more than it had left.

## What it costs

A creep that hops over the border to a healer we cannot see draws fire until it first comes back mended: a few volleys, 10 energy a tower each.

## Not changed

At threat 2 the room still stops upgrading and remote crews while an enemy the towers cannot kill stands outside a closed line. With this change that no longer lasts a creep's life for an enemy that cannot be healed; the wider rule is left for a case that shows it.

## Files

- `src/defense/TowerPlan.ts`: the edge rule, option `mended`
- `src/processes/colony/DefenseProcess.ts`: `mendedOutside`, `rememberForce`, `state.shot`
- `test/colony/Decisions.test.ts`, `test/colony/Siege.test.ts`, `test/defense/ThreatModel.test.ts`, `test/helpers/sim.ts`

Not yet seen live.
