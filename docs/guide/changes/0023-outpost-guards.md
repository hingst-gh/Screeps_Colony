# Change 23: guards for the rooms next door

## Why

When an Invader appeared in a room the colony harvests, miners and
haulers went home and the room stood idle for 500 ticks or more, again
and again while the Invader lived (up to 1,500 ticks). An Invader core
would have closed a room for good: it reserves the controller, and the
bot treated any core as a stronghold. Two thirds of the first room's
income comes from next door.

## What changed

- A Guard process per colony. It reads the notes on neighbouring rooms
  with sources and orders guards against armed Invader creeps and level
  0 Invader cores, then directs the fight.
- `src/defense/GuardPlan.ts` decides how many guards a group takes (one
  or two), or that it is too strong and is waited out.
- A guard body: sets of 3 ATTACK, 1 RANGED_ATTACK, 4 MOVE.
- The notes on a room now hold the Invader group's strength and a core's
  level. A room seen empty of Invaders is safe at once; the 500 tick
  wait remains for Hostile players.

## Choices that are mine

- Close combat with a little ranged attack, no healing: the most damage
  for the energy against the small Invaders that appear in rooms nobody
  owns.
- A fight is taken when the expected damage is under 70% of the guards'
  health.
- Guards are spawned at priority 60: after the home room's miner and
  hauler, before remote crews.
- Guards never fight other players. That stays with the conduct rules.

## Limits

- Not seen live yet. Tested in the simulator against a single Invader, a
  group too strong, a level 0 core and a stronghold.
- After a core dies, its reservation runs down before harvesting can
  resume. The reserver does not yet attack that reservation.
- A guard that has finished waits in the room until it dies of age.
