# 0247: Sell orders start just under the cheapest other offer

## What was seen

The first live sales, W26S21's hydrogen on December 31. 52 units went
to a buy order for 18,566 credits (357 each), and our sell orders at
395.658 and 389.461 were bought up within a few hundred ticks. Read at
tick 75899870: the cheapest other sell order asked 433.423, the next
ones 433.424 to 437.344, and the best buy order paid 392.344.

## Cause

Our sell order started at the usual price, the middle one of the
game's daily average prices. That average counts every trade, also the
ones at buyers' prices, so it lies under what sellers ask. And any buy
order paying 85% of the usual price was taken before an order of our
own was placed at all.

## What changed

- A sell order starts just under the cheapest sell order of another
  player of at least 500 units (`MARKET_RIVAL_MIN`), never under the
  usual price and at most 15% over it (`MARKET_ASK_MAX`). It still
  drops 5% of the usual price every 5,000 ticks unsold, down to 85%.
- A buy order is taken at once only when it pays at least what our own
  order would bring after the 5% fee: the standing order's price, or
  the price it would start at.
- With no other sell order in sight nothing changes.

`src/trade/MarketPlan.ts` (`start`, `ask`, `sell`), settings in
`src/config/Tuning.ts`.

## What it is worth, and what is not known

For hydrogen about 10% more a unit (432 less 5% fee is 411, against
357 to 396). Whether buyers take our order at that price is not known:
ours may have sold so fast only because they were the cheapest by far.
If not, the order steps down and after 10,000 ticks matches the best
buyer seen today.

## How it was checked

Two new tests in `test/trade/Market.test.ts`: the start price, the
buyer left alone or taken, the bounds and the stepping down. The whole
suite passed, 1,030 tests.

Not yet seen live. To check: the price of the next sell order against
the cheapest other one, and how long it stands.
