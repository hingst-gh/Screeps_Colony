# 0249 Siege: no wall behind a long walk under fire

## Why

Fifteen practice sieges from a level 8 home against our own level 5
and 6 rooms. Whenever the gate near the border was too strong to break
quickly, twelve times of twelve, the planner chose a wall on the far
side of the base instead. The squad walked thirty tiles past two
towers to get there, strung out over ten tiles, and lost four to eight
creeps without touching a wall.

Nothing judged that walk. The plan was played ahead from the tile in
front of the wall, as if the squad were already there.

Afterwards each siege tried to wear the towers down from the border.
The cheap probes it sent first never reached their crossing: their
path ran along the border row of the room next door, the border
carried them over at the wrong tile deep in the towers' reach, and one
volley killed each. The attempt was then judged by that.

## What changes

- **The walk to a wall is judged before the wall is chosen.** For each
  border, the tower fire on every tile of the shortest walk to the
  wall is added up. Above `SIEGE_APPROACH_FIRE` (11,000) the wall is
  passed over for the next one; if the border the squad would come
  over has no wall left, no squad is made and the reason is given in
  `explain("Siege")`.
- **A long walk that is allowed is made in file.** More than eight
  tiles from the border to the wall under towers
  (`SIEGE_LONG_WALK`), nobody steps away from the creep behind it, as
  past a fallen wall.
- **A probe goes to the tile beside its crossing**, with every border
  tile barred on the way, and steps onto the crossing only from there.

## What the practice runs say

| | Before | Now |
|---|---|---|
| Strong gate: squad sent to the far wall | 12 of 12 | 0 of 10 |
| Creeps lost in those sieges | 4 to 8 each | none |
| Probes that reached their crossing | none | all |

The weak-gate room is taken as before.

## What it does not do

- The limit is narrow and a starting value. The longest walks of
  sieges won in the test worlds come to about 10,400; the far wall in
  the checkerboard room came to 12,720. It will need moving as we
  learn.
- It refuses that walk; it does not make the squad able to do it.
  On the way back from such a walk the squad's rules for leaving,
  made for a one-tile gap, held it up: wreckers led, one waited under
  fire for a healer four tiles behind, and the healers waited for a
  fighter that stood still. That is not fixed.
- A room whose only breakable wall lies behind a long walk is now
  left alone, apart from wearing it down at the border where that
  pays.

## Tests

One new test of the judgement per border. 1,031 tests pass; the
stress tables are unchanged.

No siege runs on the live bot; nothing changes there until a room is
named with `besiege`.
