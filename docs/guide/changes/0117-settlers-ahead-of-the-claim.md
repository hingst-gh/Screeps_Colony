# 0117: Settlers set out before the room is claimed

## Why
The owner saw a claimer go to W26S21, six rooms away, with nobody
behind it. Settlers were only ordered for a room we already own, so a
new room stood empty for their spawn time and the whole walk. Its
controller cannot be upgraded or its spawn built in that time, and a
room claimed at level 1 has no safe mode.

## What changed
- The parent orders the three settlers before the claim: for a room
  one or two away as soon as the claimer is made, for a room further
  off once the claimer has half the way behind it
  (`SETTLERS_AHEAD_SHARE`). By then the way is known to be open.
- They fill up at the parent's storage and walk to the controller of
  the room being claimed. Once it is ours, the same three are the
  colony's settlers; nothing is ordered twice.
- If the claim falls through, the nearest colony takes them in and
  gives them work.
- The same rule serves a room that goes neutral at a known tick: its
  claimer leaves early to stand at the controller, and the settlers
  follow when it is halfway.

## Not changed
Miners for the new room's sources are still ordered after the claim.

## Measured
Simulator, room next door, parent at level 4: the settlers' wish stands
26 ticks before the claim instead of after it. The first settler still
arrived at the same tick there, because the parent was short of energy
after paying for the claimer, not of time. The gain is the walk of a
far room: for W26S21 about 150 ticks.

## Test
`test/colony/Growth.test.ts`, "claims the room the owner named...".
