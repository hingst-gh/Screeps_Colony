# Change 85: several hunters together against a stronger Invader group

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## Why

A keeper room with three worked sources reaches the 100,000 energy
that calls a raid about every 2,500 ticks, when a stronghold stands in
the sector. The game then sends two to five small Invader creeps, each
boosted half the time, so most groups hold at least one boosted creep,
and those are too much for one hunter (change 76). The hunter went
home, and the room earned nothing for up to 1,500 ticks, until the
Invaders died of age. One more hunter costs 3,500 to 4,400 energy; a
raid waited out costs up to 60,000 of income.

## What changed

- `KeeperPlan.sortie` works out how many hunters of the room's body
  clear a group, at most three. It is counted cautiously: together
  they have to out-shoot the group's healing, and any one of them has
  to stand the whole group shooting at it alone, with only its own
  healing, until the last Invader falls.
- While a keeper room is unsafe because of Invader creeps, and storage
  holds 30,000 energy, the Keepers process orders the hunters that are
  missing. They wait at home; a hunter that fled mends there and counts
  again when whole. Once enough are alive they go in together, healers
  first, each healing itself.
- A group beyond three hunters is left alone, as before:
  `explain("Keepers ROOM")` says "too strong for 3 hunters together".
- The extra hunters live out their lives as ordinary hunters in that
  room and are not replaced.
- The room is remembered for 1,500 ticks after a raid took it off the
  list of worked rooms, so the hunters are not sent elsewhere meanwhile.

## Examples, with the level 7 hunter for four lairs (13 RANGED_ATTACK, 6 HEAL)

| Group | Hunters |
| --- | --- |
| a shooter and a healer, plain | 1 |
| one boosted shooter, one plain, a plain healer | 2 |
| a plain shooter with a boosted healer | 2 |
| two boosted shooters with a boosted healer | none: left alone |
| two boosted healers | none: left alone |

## Checked with

- `test/keepers/KeeperPlan.test.ts`: the table above.
- `test/colony/KeeperRoom.test.ts`: a third raid (one boosted shooter,
  a plain one, a healer) makes the one hunter leave; a second hunter is
  made, the two go in together and clear the group.
- The simulator learned `rangedMassAttack`.
