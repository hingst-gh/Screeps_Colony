# 0148 Siege: nobody goes in one at a time

## Why

The owner's rule for all squad tactics: there must be staging for the
squad, so that creeps do not arrive one at a time. The siege squad already
gathered at home, met in the room before the target and went in together.
Two places still let a single creep walk in.

## What changed

- **Raids on outposts.** The two raiders act only as a pair. If one is
  lost, the other walks home and waits there for its replacement. Before,
  the survivor stayed out and the replacement walked out alone.
- **A siege with nobody left inside.** If every creep of the squad in the
  target room is gone, the creeps waiting next door go in only as a whole
  squad. Before, a single replacement walked in.
- **Time limit.** Both waits end after 600 ticks (`SIEGE_STAGING_WAIT`,
  the limit the guard squads use): the raid or siege is given up for now
  and the creeps come home.

## Left as it is, on purpose

- While a squad stands inside, a replacement joins it once a healer and
  another creep can go together, or when the walk is safe for one creep.
  That is a relief joining a standing squad, not a lone attack.
- After a loss the squad stays as long as its healing covers the damage,
  and pulls back to the room before the target when it does not. It is
  judged by healing against damage, not by head count.
- A bouncer in a war of attrition is a single creep by design: it stands
  on the border tile and fights nobody.

## Checked

- New test: a raider left alone walks home and does not go out again
  alone. The rule for a siege with nobody left inside has no test of its
  own yet.
- All 908 tests pass. Nothing here runs until a room is named with
  `besiege()`.
