# Change 63: the market, with limits on prices and credits

Built ahead on 2026-12-24. It needs a terminal (level 6), so nothing
runs on the live colony yet. Credits at the time of writing: 0.

## What was there

The terminal sold finished factory goods to the highest buy order in
reach, at whatever that order paid. It never bought, never placed an
order, and did nothing with surplus minerals.

## What changed

- **A usual price** per resource, from the game's 14-day history: the
  middle one of the daily averages. Too little trade means no usual
  price, and then nothing is bought and only finished goods are sold.
- **Selling surplus.** Finished goods, bars above 2,000 and base
  minerals above 20,000 in a room are offered, 5,000 at a time; the
  keeper brings them to the terminal. A buy order is taken only at 85%
  of the usual price or better, after the energy of the send.
  Otherwise the bot places its own sell order at the usual price and
  lowers it slowly, never under 85%.
- **Ranking by what is left.** Orders are compared by price less the
  energy the send costs, at the usual price of energy. Before, a far
  order that paid a little more won even when the send ate the gain.
- **Buying.** Only base minerals the labs are short of. Only at 115% of
  the usual price or less. Never with credits at or under the reserve
  (10,000), and one purchase uses a fifth of what is above it.
- **Console.** `market()` shows limits and totals; `market("buy off")`,
  `market("buy on")`, `market("reserve", N)`.

## Why

- Minerals sell for more than energy, and the room digs more of its own
  mineral than its labs use. A sell order at the usual price earns the
  asking price for a 5% fee; a buy order pays whatever was bid.
- A room digs one mineral and the labs need seven. Until we own rooms
  with the others, buying is the only way to make boosts.
- "No speculative trades": nothing is bought to sell again, no buy
  orders are placed, and every purchase has a named use.
- On this shard the game's own traders pay 419 for goods that players
  trade at several thousand. The floor keeps the bot from taking 419.
  Where no player trades exist (the season world) there is no usual
  price, and goods go to the best order as before.

## The numbers

- Floor 85%, ceiling 115%: about the spread between bids and asks.
- Start-up floor 50%: a sell order needs credits for its fee and we
  have none. The first sales may go cheap; that ends at 10,000 credits.
- Reserve 10,000 credits: a starting value. Set your own with
  `market("reserve", N)`.

## Not done here

- Selling energy, and buy orders of our own.
- Buying ghodium for the nuker (too costly to count as a need).
