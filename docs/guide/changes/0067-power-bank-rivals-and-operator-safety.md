# Change 67: rivals near a power bank, and operators keep clear of enemies

Built ahead for level 8, on top of changes 62, 65 and 66.

## What changed

- **Rivals near a bank.** The price of a bank already counted attackers,
  healers, carriers, distance and decay. It now also counts who lives
  near it. Each room of another player at level 7 or more within 2
  rooms of the bank lowers what the bot will pay for each power by a
  fifth: 15, then 12, then 10 energy. Their crew may reach the bank
  first, and then ours walks home with nothing, because the bot never
  contests a bank. League rooms count the same.
- **An enemy's room near a bank.** A bank within 3 rooms of a room owned
  by a player who has attacked us is left alone.
- **Operators keep clear.** Under attack an operator stays 4 tiles from
  armed enemies: it steps back toward storage and uses only the powers
  it can reach from there. A power creep that dies cannot be spawned
  again for 8 hours.
- **A healer alone in the bank's room** (its attacker still walking, or
  dead) now waits near the bank. Before, it stood where it had entered,
  on the exit tile, and would have been carried back and forth between
  the two rooms.

## Looked at and not built

Boosted crews. With the strongest boosts one pair breaks a bank in under
900 ticks instead of three pairs in 3,300. That saves about 20,000
energy and costs 1,350 of the strongest compounds, which are worth far
more. It would only pay for a bank found very late, and the observer
looks now see to it that banks are found early (change 66).
