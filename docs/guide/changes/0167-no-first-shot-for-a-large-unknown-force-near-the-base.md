# 0167: No first shot for a large unknown force near the base

Your rule of December 27: "We should fire on unknowns sooner if they
are that large or are able to do significant damage to our base".

## Why

Played against ourselves in the Sim Lab, a squad of eight siege creeps
walked up to the wall of a level 4 room and stood there for 21 ticks
without a shot from the tower. The rule so far: a stranger who has done
nothing is not fired on, whatever it carries, unless it stages (several
combat roles waiting in one spot for 25 ticks). Against a squad that
size the first shot is the wall coming down.

## Rule

For a Neutral player's creeps in a room we own:

- **What is counted:** fighting parts. ATTACK, RANGED_ATTACK, HEAL,
  and WORK on creeps that carry nothing (dismantlers), as long as the
  group has at least one creep that can fight or heal. Boosted parts
  count for what they do.
- **Significant** means measured against the room: 20 or more fighting
  parts and towers that cannot hold the force alone (its healing beats
  their fire, or there are none); or 60 or more parts whatever the
  towers.
- **When:** as soon as one of those creeps is within 10 tiles of a
  rampart, spawn, tower, storage or terminal of ours. A tower does 450
  a shot at that range, so the fire is worth its energy, and the force
  is not yet at the wall. At the room's edge it is only watched.
- **Then:** the player is hostile, as after staging, and fades the
  same way. Towers, defenders, boosts and safe mode act as against any
  attacker. You get the usual notice, with the numbers.

## Not changed

- A lone small raider or a small armed group passing through still
  gets the first shot.
- League members and Cooperative players: nothing here applies.
- When a tower fires at a hostile creep is its own rule: it still does
  not spend energy on healing it cannot beat. What the new rule brings
  forward in that case is the defenders and the rest.
- Ramparts and their layout.

## Checked

`test/colony/Simulation.test.ts`: a force of 130 parts is left alone
at the edge and fired on within 3 ticks of coming near; a raider with
5 ATTACK and a medic beside the base are not; 24 ATTACK parts without
healing are not (the tower holds them); 10 ATTACK with 45 HEAL are
(hostile at once); a Cooperative player's large force is not.

## Where to change it

`FORCE_MIN_PARTS`, `FORCE_LARGE_PARTS`, `FORCE_RANGE` in
`src/config/Tuning.ts`; the rule itself is `Rules.isOverwhelming`.
