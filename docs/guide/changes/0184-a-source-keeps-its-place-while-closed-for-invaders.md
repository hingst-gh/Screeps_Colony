# 0184: A source keeps its place while its room is closed for Invaders

## Why

Found live at tick 75815700, while checking change 0183. An Invader had entered W29S23, where W29S22 works its best remote source (63 tiles, 2.7 times its cost). A closed room's sources were taken off the colony's list, and the free place went at once to the next source that would do: W27S22, 103 tiles away, forecast at 1.2 without a road, with a miner and five haulers to make. The Invader lives a few hundred ticks; the new crew costs about 6,800 energy and most of an hour of spawn time, and the crew of the closed room was free to be sent there too instead of waiting next door.

The same thing explains earlier moves of W27S22 between colonies after raids.

## What changed

- A source the colony works stays on its list while its room is closed for Invaders only. Its crew waits next door (change 0175), no new crew is ordered for it meanwhile (change 0139), and no other source is taken in its stead.
- `explain("Outposts ROOM")` says so under the source: "Closed for an Invader until tick N".
- A room closed for a player's fighters is still given up for the time, and a room the colony does not work yet is still left alone while armed creeps are seen there.

## Not undone

W29S22 already took W27S22. That source is now held, and the ordinary rules decide about it: it gives way if a clearly better source is free, and it is dropped if it does not pay.

## Tests

`test/outposts/OutpostPlan.test.ts`: "keeps a room we work on the list while it is closed for Invaders only". `test/colony/Outposts.test.ts`: the Invader test now checks the source stays listed.
