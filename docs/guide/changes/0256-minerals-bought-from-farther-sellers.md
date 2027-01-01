# 0256: Minerals for the labs are bought from sellers farther away

From the live check at tick 75906559.

Seen: W26S21 has three labs and only hydrogen. Buying was on, credits
stood at 3.4 million, and nothing had ever been bought. The bot said:
"Z is wanted by the labs (0 held), but nothing in reach is offered at
31.356 or less (usual price 27.266)". Zynthium was on offer at 28.614
and 27.818.

Cause: the price cap of 115% of the usual price was held against the
seller's price plus the energy for the send, with that energy counted
at its market price. Energy trades at 161 to 168 credits. The seller
at 28.614 needs 0.35 energy a unit to fetch, which made its zynthium
count as 86. Only a seller a few rooms away could ever pass.

Changed in `MarketPlan.bestBuy` and `TradeProcess`: the cap is held
against the seller's price alone. The send has its own limit,
`MARKET_BUY_SEND_MAX`, 1 energy a unit. Among the sellers that pass
both, the cheapest with the energy counted in still wins, so a near
seller is preferred over a far one at the same price.

Why 1 energy a unit: a purchase is at most 3,000 units, so at most
3,000 energy from a terminal, and the room itself digs about 20 energy
a tick. That is the price of having the labs work at all. A seller at
the far end of the world costs more than that and is left out.

Expected live: 3,000 zynthium from W13S19 for about 86,000 credits and
1,060 energy, then utrium and keanium the same way as their turn
comes (one purchase every 200 ticks).

Test: `test/trade/Market.test.ts`, "takes the cheapest offer all told, within the ceiling" gained
the live case: three sellers, none passes the old way, the middle one
is bought with the limit on the send.
