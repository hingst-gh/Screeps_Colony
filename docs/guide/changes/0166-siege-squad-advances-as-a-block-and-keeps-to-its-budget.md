# 0166: The siege squad advances as a block, calls a stray back, and keeps to its budget

Second round from the Sim Lab self-play, after the same matches were
run again on note 0165. The squad now formed up cleanly in a line
along the passage under the top edge. Then it stood there.

## What the rerun showed

1. **Nobody advanced.** Two wreckers stood on the tiles meant for the
   healers and waited for the healers to come up; the healers could not
   reach those tiles. The game's own `moveTo` counts every creep as a
   wall, and the passage is one tile wide. No wrecker touched the wall.
2. **One wrecker walked off alone.** Its tile at the wall could only
   be reached past the line, so its path went round through the whole
   room. The tower fired on it for 16 ticks and it died.
3. **The squad left because of that one creep**, and the second entry
   was refused: "the defender repairs the wall as fast as it is
   broken". That figure counted every creep with WORK and CARRY in the
   room, miners and upgraders included, as mending the wall at full
   rate.
4. **The unwalkable route** was not caught: there the squad meets in
   the home room itself, so the limit of note 0165 never applied.
   Creeps on their way counted as "coming", were replaced as they died
   of age, and 172,000 energy was spent against a budget of 117,750,
   because every new try set a new budget.

## Change

- **Moving at the wall** (`SiegeAdapter.blockStep`). A squad creep's
  path is laid as if its squad mates were not there; a mate standing
  still costs a little, so free ground is taken where there is some.
  Where the next tile holds a mate standing still, the two change
  places. The room's edge is never walked.
- **A stray is called back.** The allowance of note 0165 (a struck
  creep falls back to healers that would cover the damage) now reaches
  ten tiles and lasts up to eight ticks.
- **Counted repair is limited by energy.** Mending costs one energy
  for 100 hits. The defender is credited with its WORK parts, but no
  more than its sources earn (10 a tick each) plus what is stored,
  spread over 1,000 ticks.
- **Nobody arrives.** With nobody of the squad in the target room, the
  clock now runs whether or not creeps are on their way, for 600 ticks
  or four times the walk. If nobody of that entry was ever inside, it
  counts as a squad that never arrived (two in a row end the siege
  until you name the room again).
- **One budget for the whole siege.** What earlier squads cost stays
  counted. A try that would go past the budget is not begun, you are
  told, and `besiege("ROOM")` grants a new one.

## Checked

- The line as it stood in the rerun, in the test world where creeps
  block each other (`test/siege/formup.test.ts`): with the game's
  `moveTo` the squad never reaches its places in 40 ticks and a creep
  leaves the passage; with the new stepping all eight are in place
  after 11 ticks and nobody leaves it.
- Scan test: six workers of 5 WORK in a room with one source and
  nothing stored count as 1,000 hits a tick, not 3,000.
- The 48 stress sieges: 24 won as before, no creep lost, on average 3
  ticks slower than on note 0165.
- All siege tests pass.

## Not seen yet

Whether the squad now breaks the level 4 room in self-play. The Sim
Lab runs the matches again.
