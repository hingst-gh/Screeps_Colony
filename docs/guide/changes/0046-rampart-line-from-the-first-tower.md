# Change 46: the rampart line starts behind the first tower

Built ahead: W29S22 is level 2 as this is written. See "Built ahead,
not yet seen live" in `how-it-works.md`.

## Why

The line used to wait for level 4 and a standing storage. Played
through on W29S22's real terrain in the simulator, that put the
finished line at tick 17,100 after the first spawn, with the room's
safe mode ending at 20,000. Any slower start and the base would have
stood open, with only the spawn and tower under ramparts.

## The rule now

- The line is planned from level 3 (`WALL_FROM_LEVEL`), once the first
  tower stands. A line no tower covers only delays an attacker.
- Below level 4 it waits while safe mode still has more than 5,000
  ticks to run (`WALL_SAFE_MODE_LEAD`): nothing can attack then, and
  the energy raises the controller instead. The line takes about
  1,500 ticks to stand at level 3.
- Below level 4 it is only built if it is at most 40 tiles long
  (`WALL_EARLY_MAX_TILES`). Each rampart costs 300 energy to raise to
  the level 3 goal and 3 more every 100 ticks to keep; a long line in
  open ground would eat a level 3 room's income. Such a room waits for
  level 4 as before.
- The planned storage tile counts as part of the base from the start,
  so the line does not move when the storage is built.

## What the simulator showed (W29S22's terrain, 23 tiles of line)

| | Line stands | Level 4 |
|---|---|---|
| Line at level 4 with storage (before) | tick 17,069 | tick 16,251 |
| Line at level 3, started at once | tick 8,175 | tick 17,692 |

Starting at once costs level 4 about 1,400 ticks. Waiting for the last
5,000 ticks of safe mode keeps most of that: in the live room the line
would start around tick 15,000 and stand around 16,500.
