# 0122: Defenders nobody needs any more are taken apart

## Why
W29S24 made four small defenders against an Invader. When it was
gone they stood beside the spawn without a task for the rest of their
1,500 ticks.

## What changed
When no defender is wanted, no enemy is in the room, the threat level
is 0 and the colony is not at war, the defenders wait 300 ticks
(`DEFENDERS_STAND_DOWN_TICKS`) and then walk to the spawn, which takes
them apart. The game gives back part of their cost by the life they
had left, dropped beside the spawn for the haulers.

## Not changed
While a war with a player is remembered, the defenders kept for it
stay. Small bodies in a hurry stay too: a small defender now beats a
full one too late.
