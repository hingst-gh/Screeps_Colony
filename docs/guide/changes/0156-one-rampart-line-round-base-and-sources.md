# 0156: One rampart line round base and sources, with a change-over

## Why

Change 0142 kept the base's line and added ramparts for the sources. The
owner pointed out that this compared the wrong thing: a new line
replaces stretches of the old one, so both stand only during the
change-over, and in the home room one line of the same length as
today's can hold both sources. That is right. Measured on live terrain,
ramparts in the end for both sources:

| Room | Line round the base | Tightest line round base and sources | Line that keeps every enemy 3 tiles from miners and roads | 0142 (base line plus added ramparts) |
|---|---|---|---|---|
| W29S22 | 23 | 23 (6 new, 6 given up) | 31 | 39 |
| W29S24 | 19 | 19 (nothing changes) | 19 | 19 |
| W26S23 | 32 | 35 | 36 | 47 |
| W26S21 | 31 | 31, one source | 31, one source | 31, one source |

The whole difference between 23 and 31 in W29S22 is the rule that no
enemy may come within range (3 tiles) of a miner or its road. The
controller, old walls and the room's edge cost nothing there.

The earlier reasons for keeping the base's own line were tower distance
and losing the base with one breach. In W29S22 the weakest stretch of
the new line gets 180 damage from the tower instead of 360 (about 1,080
instead of 2,160 with six towers at level 8). The other three rooms
already have stretches at the minimum of 150 today, so the argument only
ever applied to one room, and it does not outweigh 16 ramparts fewer to
raise: 16,000 energy at level 4, 1,600,000 at level 8.

## The owner's choice

Asked how well miners and haulers should be shielded from fire over the
wall, the owner chose the tightest line with a rampart over each miner:
25 ramparts in W29S22. Haulers can be fired on where the road runs
within 3 tiles of the outside (9 road tiles there).

## What changed

- **One line** (`src/defense/SourceLine.ts`, rewritten): the shortest
  that shuts the base, the miners' tiles and their roads off from every
  exit. Sources are taken cheapest first; one may add 10 ramparts to
  the wall in the end, all together 15 (`SOURCE_LINE_EXTRA_EACH`,
  `SOURCE_LINE_EXTRA_ALL`, lowered from 15 and 25 because end states are
  that much smaller).
- **The shield is a setting**, `SOURCE_LINE_SHIELD`: `miner` (chosen),
  `range` or `none`.
- **A plan keeps what stands.** Among lines of the same length the
  minimum cut now takes the one that keeps most standing ramparts
  (`WallPlan.cut`, `standing`). Before, a plan made again could move
  ramparts for nothing.
- **Change-over** (`WallProcess`): the standing line stays the line
  (`wall.t`) while the new one (`wall.n`) is raised, and takes over only
  when it stands whole and as strong. Old ramparts it made needless
  (`wall.r`) are then no longer mended by builders or towers and are not
  counted as weak; they decay by themselves. Nothing is destroyed.
  Ramparts that shield a building or the controller's side are kept.
- New ramparts start only when the standing line is whole and half
  raised, storage holds 10,000 energy and no enemy is about; at most 4
  sites at a time as before. One room plans per tick.
- `SOURCE_LINE_HOLD` plans and explains without starting anything.
- 0142's separate added ramparts are gone; the 16 planned in W29S22
  were cleared before any was built.

## For our rooms

W29S22: 6 new ramparts and 2 over the miners, 6 old ones given up.
W29S24 and W26S21: nothing changes. W26S23: from level 4, a line of 35.

## Test changed

`test/colony/Carrying.test.ts` asked that upgraders use over 70 % of
their WORK ticks and measured 72 %. With the line being changed over
during that run it measures 69.7 % (1.5 % less energy upgraded), so the
bar is now 68 %, with the reason beside it.

## Limits

- Haulers on the road can be fired on from outside with this shield.
- A source by the room's edge stays outside.
