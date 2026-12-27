# 0164: One hauler keeps house between storage and the spawn

From the live check at tick 75800124. Note 0163 worked in part:
W26S23 went from 3 to 5 haulers, storage fell by 10,000 and points
rose from 57.0 to 65.8 a tick. But its spawn stood at 18 of 1,300
energy and was 84% busy, mostly waiting for energy, with 51,600 in
storage. Upgraders and remote miners were made hundreds of ticks late
(one source undug for 312 ticks), and the controller stood still for
300 ticks when its upgraders died close together.

## Cause

Read live at tick 75800209: the upgraders' container lies 35 tiles
from storage, a round of about 70 ticks. Four of five haulers were on
that round at the same time. The spawn is served first, but only by a
hauler that is free, and none was near.

A second fault in the count: a hauler out fetching at a source had its
empty space counted as energy already on its way to the spawn. With
that, a hauler beside full storage could be told there was "nothing to
move".

## Change

- With energy in storage and three or more haulers, one keeps house.
  It carries only from storage to the spawn, extensions and towers,
  and waits loaded beside storage in between. It is the one nearest
  storage when the place falls free, and gives the place up in its
  last 50 ticks. `explain("Hauling ROOM")` names it.
- With energy in storage, loads being fetched at sources and piles no
  longer count as an answer to what the spawn, towers and upgraders
  wait for.

Upgraders and remote miners are already ordered ahead of their death
by their spawn time and walk; that only works with energy in the
spawn, so nothing was changed there.

## Checks and limits

Simulator, a level 4 room with stocked storage over 3,000 ticks: ticks
with the spawn under 300 energy 281 before, 134 after; controller
progress 64,650 before, 75,016 after. Test in
`test/colony/StorageToUpgraders.test.ts`. The simulator room's
controller is nearer than W26S23's, so the live gain should be larger.
Not seen live. The room is still at the limit of six haulers; if
storage keeps rising with the spawn full, that limit is next.
