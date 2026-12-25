# 0115: A way shut by another player's standing creep holds what lies behind it

## Why
The only way north through W26S23 is one tile wide, and a league
member's lookout stood on it. Our claimer for W26S21 waited below it
until it died, and the bot would have sent the next one after it.

## What changed
- A travelling creep that gets no further than two tiles in 30 ticks
  while another player's creep stands within two tiles writes the room
  down as shut (`Memory.blockedWays`: tick and whose creep).
- A shut room is left out of longer trips and of the reach of rooms to
  claim. A claim whose only way leads through it is held: the decision
  log says so, and `explain("Expansion")` names the room, the player
  and the latest tick it is tried again.
- Scouts still try the way. The mark goes as soon as one of ours comes
  out of the room on another side than it went in, or after 1,500 ticks.

## Limits
The first creep still walks there and waits. Nothing is asked of the
other player; whether to ask them to move is the owner's call.
A remote source whose way leads through a room marked shut is dropped
with it for that time, so a false mark costs income: watch for marks
on rooms we mine through.

## Test
`test/movement/BlockedWay.test.ts`.
