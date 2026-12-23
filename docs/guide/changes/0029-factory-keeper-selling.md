# Change 29: factory, keeper and selling

## What changed

- The factory site is placed at controller level 7, touching storage.
- New process `Trade ROOM`: decides what the factory makes, keeps one
  keeper moving resources between storage, terminal and factory, and
  sells finished goods from the terminal to buy orders in reach.

## Why

- Goods are where a mineral turns into income. In Season 12 they are
  the only score; on the main world they sell for credits.
- Only the first goods of each chain are made (alloy, wire, cell,
  condensate). Everything further up needs a factory level, which takes
  a power creep the bot does not have.
- A bar is pressed only when a deposit resource is in store to use it
  with. Bars alone do not sell, and the plain mineral is more useful.
- Selling only: taking an existing buy order costs no fee and carries
  no price risk. Placing orders and buying wait until there is a reason.
- Orders are listed with the room named, so the game returns only those
  the terminal can reach through the terminal nodes.

## Limits

- Nothing is made until deposit resources arrive; harvesting highway
  deposits is the next change.
- Not exercised in the simulator, which has no market, factory or
  resources other than energy. The three decisions (what to make, what
  to move, which order to take) are unit tested; the first real run
  will be at level 6 and 7.
- No resources are sent between our own rooms yet.
