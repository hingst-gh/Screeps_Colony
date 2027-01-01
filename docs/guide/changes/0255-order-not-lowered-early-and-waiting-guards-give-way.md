# 0255: A fresh sell order is not lowered early, and a waiting guard gives way

Two faults from the live check at tick 75906200.

## 1. Our sell order dropped 9% fifty ticks after it was placed

Seen: hydrogen placed at 426.493 at tick 75905475, lowered to 389.789
at 75905525. 986 units then sold at 389.789 while others sold at 426
to 432.

Cause: the price an order would start at is worked out anew at every
look, from the other sellers in sight. The rule for lowering an
unsold order compared our standing price with that. When the rival we
stood under sold out and no other seller of 500 units was in sight,
the starting price fell back to the usual price, and our order was
lowered to it at once.

Changed in `MarketPlan.sell`: a standing order is lowered only when it
has stood unsold for `MARKET_ASK_TICKS` (5,000). And in
`MarketPlan.start`: with no seller of 500 units in sight, the cheapest
seller of any size is used, still under the cap of 30% over the usual
price.

Worth about 36 credits a unit on the sales that went at the lower
price.

## 2. A miner wandered for 420 ticks while its source stood full

Seen in W25S21: after an Invader raid a remote miner came back into
the room at tick 75905571 and walked to and fro between 1,12 and 18,35
with its hauler behind it until 75906010. The source at 23,15 stood
full for about 420 ticks.

Cause, from room history: a guard of ours waited at 1,10 from about
75905600, on the one-tile passage along the border that the way to
the source uses. Guards and defenders are never asked to step aside,
because their place in a fight is chosen by their own process. So the
miner took the long way round, lost that path when it was reworked
without the guard in it, came back, and so on. It got through on the
first pass after the guard had left.

Changed in `Standing.movable`: a guard or defender with no enemy in
its room gives way and trades places like any waiting creep. A
defender of a room under siege keeps its post even then, since the
enemy that stepped over the border is back in a moment.

## How it was checked

- `test/trade/Market.test.ts`: a fresh order stays when its rival is
  gone (fails without the change: it was lowered).
- `test/movement/Mover.test.ts`: a walker passes a waiting guard in a
  corridor, and does not move it while an enemy is in the room.
- Whole suite passed, 1,038 tests.

Not yet seen live. To check: no price change on a sell order younger
than 5,000 ticks; after the next raid on a remote room, ticks from the
Invader's death to the miner digging.
