# 0077: Towers placed where they cover the rampart line best

## What changed

A tower went on the first free checkerboard tile next to the spawn, the
same way as an extension. A tower does 600 damage up to 5 tiles away
and only 150 from 20, so a few tiles decide what it is worth at the
wall.

Now, of the 16 nearest free tiles within 5 of the spawn, the tower takes
the one that leaves the weakest point of the line best covered by all
towers together (`Placement.towerSpots`). The line is the planned
rampart line; before one is planned, the room's exit tiles. With equal
weakest points the better average decides, then the nearer tile. Later
towers are placed the same way and so spread toward the sides the
earlier ones cover least. When the core is full (level 8) the choice
widens to any free tile as before.

Towers already standing are not moved.

## Why

From the comparison with top bots: they place towers by damage on the
wall, not by distance to the spawn. Extensions do not care which of
those tiles they get; towers do.

## Settings (src/config/Tuning.ts)

`TOWER_SPOT_CHOICES` 16, `TOWER_SPOT_RANGE` 5.

## Not seen live yet

W29S22 sites its first tower at level 3. Look at where the site appears
compared with the exits and, later, the rampart line.
