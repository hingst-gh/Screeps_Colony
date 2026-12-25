# Change 68: an operator gives the factory its level

Built ahead. Asked for by the level 7 and 8 economy work, whose factory
code (change 66, factory chains) already makes leveled goods once a
factory has a level and a power creep keeps it running.

## What changed

- **OPERATE_FACTORY is in the operator's order of powers**, once, as the
  eleventh level. FORTIFY's second level gave up its place for it.
- **Your word first.** The first use of this power gives a factory its
  level, and the factory keeps it for good. The operator does that only
  after `powerFactory("ROOM")`. `power()` tells you when an operator is
  waiting for it.
- **Kept on only when useful.** The effect costs 100 ops for 1,000
  ticks. The operator renews it while the room holds at least 100 wire,
  cell, alloy or condensate: what a level 1 good is made from.
- **A guard on your own typing.** A level 1 factory can only be run by
  OPERATE_FACTORY at level 1. `powerDo("upgrade NAME OPERATE_FACTORY")`
  refuses while a factory of ours has the level the operator holds, and
  says how to insist.

## Also agreed with the economy work

The keeper loads the power spawn from 100,000 energy in storage and the
power spawn processes from 150,000. The market never sells power. The
market buys ops for a room with an operator when it holds under 1,000,
once there are credits.
