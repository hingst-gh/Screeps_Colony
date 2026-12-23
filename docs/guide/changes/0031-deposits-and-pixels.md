# Change 31: highway deposits; pixels from spare CPU

## What changed

- **Deposits.** New process `Deposits ROOM`. From controller level 6 it
  has scouts look at the highway rooms within 3 rooms, picks the
  freshest deposit that is safe and lasting, and keeps one harvester
  (3 WORK, 2 CARRY, 5 MOVE per set) carrying loads home to storage.
  Room notes now record deposits.
- **Pixels.** At the end of each tick, a full CPU bucket is turned into
  a pixel when the bot is using little CPU and nothing is going on.
  `pixels()` in the console reports on it.

## Why

- Deposits are the second ingredient of everything the factory makes.
  Without them the factory and the selling of change 29 have nothing to
  do.
- A deposit's wait between digs grows with all that was ever dug from
  it, so the bot works fresh ones and drops them at 80 ticks per dig.
- Pixels: Drenin asked for them (2026-12-23) to unlock decorations, on
  two conditions: making them must never impede the colony, and the
  colony must never count on them, since the balance may be redeemed
  at any time. So the bot only makes them and never spends or sells
  them. The guards follow from what an empty bucket costs: with no
  savings the bot may use only its per-tick limit, so one is made only
  while use is far below that limit and no burst is likely.

## Limits

- Rooms with a keeper lair are never entered. In Season 12 every
  highway room has a Raider Nest, so no deposit is worked there yet;
  dealing with the raiders would be season-only code and is not built.
- One harvester per colony, and only raw deposit resources are brought
  home; nothing is sent between our rooms yet.
- Deposit trips are not exercised in the simulator; the decisions are
  unit tested. First real use comes at controller level 6.
- Whether the season server allows pixels is not known. If the game
  offers no such call there, the bot does nothing.
