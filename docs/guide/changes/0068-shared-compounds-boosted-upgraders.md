# Change 68: boost compounds shared, upgraders boosted, ops bought

Built ahead on 2026-12-24. Needs labs (level 6); sharing needs two
rooms with terminals.

## What changed

- **Boost compounds between our rooms.** This was the open point of
  change 52. A room with a lab wants 1,500 of each boost compound, the
  amount for one 50-part creep. A room gives what it holds above 3,000.
  A room under attack is served before base minerals, wants 3,000, and
  the giver goes down to 1,500: its defenders are boosted with what it
  holds (change 54), so compounds made elsewhere now reach the fight.
  A send is at least 300 and at most 1,500, one per giving room every
  100 ticks. Receivers end below what a giver must hold, so nothing is
  sent back and forth.
- **Boosted upgraders.** A new standard upgrader (1,300 ticks or more
  to live) goes to the labs for GH, GH2O or, at level 8 only, XGH2O,
  when the room holds 30 per WORK part. The labs now make those three
  after the fighting compounds. If the labs cannot do it in 300 ticks
  it goes without.
- **Ops.** The market buys ops for a room where a power creep works,
  under the limits of change 64.

## Why

- Progress per energy: GH gives half as much again and is made from
  minerals we dig (G and H); on the market it costs less than the
  energy it saves. XGH2O doubles progress but its catalyst costs more
  than that is worth, except at level 8, where the game takes only 15
  energy a tick and a boost is the only way to add more toward the
  account level.
- One room makes the strong compounds (it has the catalyst); every
  room should be able to boost a defender.

## Not done here

- Upgraders are not unboosted before they die (half the compound could
  be recovered).
