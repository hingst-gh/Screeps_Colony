# 0168: The siege squad keeps its ranged fighter out of a rampart's reach, and believes the wall it measured

## Why

Third round of findings from the bot attacking its own rooms in the Sim Lab (runs on PR 275 and 276).

1. **Level 6 room.** The squad worked the wall for 110 ticks without a scratch. Then a defender with 10 ATTACK stepped into the rampart beside the squad's ranged fighter. Two towers and that defender took 990 a tick from the one creep; five healers gave back 860. Twelve ticks later the whole squad left, 130 a tick short on a creep that only had to move one tile.
2. **No second entry, for a wrong reason.** In all three runs the squad was refused a second entry with "the defender repairs the wall as fast as it is broken", also where it had just broken the wall. The repair was counted from the defender's WORK parts and energy. In a room with a full storage that count is far above what the wall really gets back.

## What changed

- `SquadBrain`: a ranged fighter that was hit two ticks running, with a melee defender beside it in a rampart, takes a tile that is beside the healers and out of that defender's reach, if one is free. One hit is not enough: a defender merely passing through a rampart on its way out is met as before, since stepping aside for those breaks the squad's shape (the two sortie tests showed this).
- `SquadBrain`: every 25 ticks at the wall the squad already compares what the wall lost with what its creeps take off it. The difference is what the defender really mends, and is now kept (`mended` in the squad's memory).
- `SiegeProcess`: that figure goes on the siege (`mended`, with the tick) and replaces the counted repair whenever the room is judged again, for the second entry and for later tries, for 20,000 ticks (as long as the defenders met are remembered).

## What to look for

- A squad no longer leaves a wall it is breaking for one ranged fighter beside a rampart.
- A withdrawal notice no longer gives "repairs the wall as fast as it is broken" where the wall was seen to fall.

## Checks

- New test: the ranged fighter's order after one hit (stays) and after two (a tile out of reach, still beside a healer).
- The scan test now also checks the measured figure against the count, fresh and too old.
- Siege tests: 135 pass. Stress sets: 24 of 48 rooms taken, none lost, every case the same number of ticks as before.

## Limits

- Only the ranged fighter steps aside. A wrecker at the wall beside such a rampart stays: it is where the wall is.
- Not yet replayed in the Sim Lab.
