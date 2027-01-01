# 0253: The cap on our sell price goes from 15% to 30% over the usual price

## What was seen

Live at tick 75903645: our hydrogen orders stood at 413.646 and each
300 units sold within a few ticks. The cheapest other seller asked
431.292. Change 0247 meant us to stand just under that seller.

## Cause

The price is capped at a share of the usual price (the median of the
last days' averages), so that one absurd offer cannot set it. The cap
was 1.15, which came to 413.646. Other sellers stood at 1.2 times the
usual price, so the cap, not the rival, set our price, 4% lower than
it needed to be.

## What changed

`Tuning.MARKET_ASK_MAX` 1.15 to 1.3. Everything else stays: only a
rival order of 500 units or more counts, and an unsold order is
lowered by 5% of the usual price every 5,000 ticks.

## What it is worth

About 4% more for each sale at today's prices, some 17 credits a unit
of hydrogen.

## How it was checked

A number only; the rule's tests in `test/trade/Market.test.ts` use
their own settings and are unchanged. To check live: our order just
under the cheapest seller of 500 units or more, and still selling. If
orders sit unsold for two checks, the cap goes back down.
