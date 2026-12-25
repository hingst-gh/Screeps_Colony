# 0124: Extensions before new ramparts in quiet times, and upgraders when energy piles up

## Why
W29S24 had 5,570 energy unused and two containers full, and upgraded
nothing. Three extension sites were waiting, and waiting extension
sites hold upgraders back so that builders get the energy. But its
five builders were on new rampart sites: a rule for holes in the wall
("a rampart that is gone comes before raising those that stand") ran
ahead of the build order, which in quiet times puts extensions first.

## What changed
- In quiet times (no enemy here, no war, no siege) and before the
  room has storage, that rule no longer goes ahead of a spawn, tower or extension site. The build order
  decides, and it takes those first.
- Waiting sites stop holding upgraders back once the energy lying in
  containers and on the ground covers what the sites still cost plus
  1,000 (`HOLD_UPGRADE_LOOSE_MARGIN`). The builders are then short of
  hands, not of energy.
