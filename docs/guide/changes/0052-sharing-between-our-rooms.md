# Change 52: sharing between our own rooms by terminal

Built ahead, for the day two of our rooms have a terminal (level 6
each). Not seen live yet; see "Built ahead, not yet seen live" in
`how-it-works.md`.

## Why

A room digs one mineral. Every boost compound needs at least two, and
the strongest need four. Without sharing, each room's labs could make
only what its one mineral allows. Second reason: a room that has run
out of energy, in a siege above all, can be kept alive by another.

## How

`Share` (new, one for the whole empire, low priority, every 100 ticks)
looks at every room of ours with a terminal and storage and decides
(`SharePlan.sends`):

1. **Energy** to a room with under 20,000 in storage (under 40,000 if
   it is under attack), from a room with over 150,000 that is not
   under attack: 10,000 at a time.
2. **Base minerals** (H, O, U, L, K, Z, X) to a room with at least
   three labs that holds under 3,000 of one, from the room that can
   best spare it. A room with labs gives only what it holds above
   6,000; a room without labs keeps 1,000. 3,000 at a time.

Each sending room sends one thing at a time. Rooms must be connected
this tick (`Game.map.hasTerminalConnection`): rooms that share a side
always are, others need a chain of active terminal nodes.

The order is written into the sending colony's memory (`share`). That
room's `Trade` process carries it out (`SharePlan.step`): the keeper
brings the goods and the energy the send costs from storage to the
terminal, then the terminal sends. An order not sent within 1,000
ticks is dropped.

In the receiving room, minerals stay in the terminal, where the labs'
keeper takes them from. Energy beyond what the terminal needs (10,000)
is carried into storage; in a room under attack a keeper is ordered
for that even though it otherwise stays home during a fight.

## Not in this change

- Nothing is bought or sold here, and nothing is sent to other
  players.
- Boost compounds are not shared yet, only base minerals.
- The simulator has no terminal network. The decisions are tested as
  plain data (`test/trade/SharePlan.test.ts`); a send has not run
  anywhere.

## Settings

`SHARE_INTERVAL` 100, `SHARE_MINERALS`, `SHARE_MINERAL_WANT` 3,000,
`SHARE_MINERAL_KEEP` 6,000, `SHARE_MINERAL_KEEP_NO_LABS` 1,000,
`SHARE_MINERAL_BATCH` 3,000, `SHARE_ENERGY_LOW` 20,000,
`SHARE_ENERGY_HIGH` 150,000, `SHARE_ENERGY_BATCH` 10,000,
`SHARE_ORDER_TICKS` 1,000.
