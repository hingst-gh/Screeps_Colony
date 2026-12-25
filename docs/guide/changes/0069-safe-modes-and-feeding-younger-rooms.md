# Change 69: safe modes from ghodium, level 8 rooms feed younger rooms

Built ahead on 2026-12-24. Safe modes need a keeper (level 6) and
1,000 ghodium; feeding needs a level 8 room and a second room with a
terminal.

## What changed

- **Safe modes in stock.** A controller gains one safe mode per level
  and nothing after level 8. 1,000 ghodium carried to it makes one
  more. Each room now keeps 3 in stock: while it has fewer, the labs
  make ghodium before the boost compounds, the keeper gathers 1,000 in
  storage, carries it to the controller in one load and makes the safe
  mode. Not while dangerous enemies are in the room, and not by a
  keeper with under 150 ticks to live.
- **Keeper size.** Up to 10 sets of 2 CARRY and 1 MOVE (was 8), so it
  holds exactly the 1,000 ghodium. A smaller keeper leaves that job.
- **Ghodium order.** Safe modes first, the nuker after: the nuker gets
  ghodium only when the 3 safe modes are in stock.
- **Ghodium shared.** It is on the compound list, so a room with labs
  is brought to 1,500 from a room holding more than 3,000.
- **Level 8 feeds the young.** A level 8 room holding over 300,000
  energy sends 20,000 at a time to a room below level 8 that holds
  under 300,000 and is not under attack, lowest level first. One send
  per giving room every 100 ticks.

## Why

A safe mode is the cheapest strong defence in the game: 20,000 ticks
in which no enemy creep can act in the room, for about 1,300 credits of
ghodium at this week's price. A nuker load is 5,000 ghodium and only
deters, so safe modes come first. Energy at level 8 upgrades at 15 a
tick at most; in a younger room all of it counts, and the terminal
moves it for a cost that is small next door.

## Limits

- Nothing buys ghodium; it is made by the labs from Z, K, U and L.
- A safe mode cannot be made while the controller is under attack by
  CLAIM creeps; the keeper simply tries again later.
- No test carries the ghodium in the simulator (it cannot carry
  minerals); the keeper's moves are tested as a plan.

## Where

`src/trade/StockPlan.ts` (rule 0), `TradeProcess.makeSafeMode`,
`src/trade/SharePlan.ts` (step 5), `Tuning.SAFE_MODE_STOCK`,
`Tuning.SHARE_FEED_*`, `Bodies` (keeper).
