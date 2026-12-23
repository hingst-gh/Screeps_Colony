# Change 27: remember who was seen in a room; reservations ahead of settlers

## What was seen

- The first claim went to W23S26. About 300 ticks earlier the bot had
  refused that room because another player's creeps were in it. A later
  look found it empty, and it was claimed. The rule "do not move in
  where another player is at work" depended on who happened to be
  visible at the last look.
- While the new colony was being founded, the next reserver waited
  behind the settlers, and a reservation was about to run out.

## What changed

- The notes on a room now keep the tick each other player was last seen
  there. A room where anyone was seen in the last 25,000 ticks (about a
  day) is not claimed.
- Reservers are made ahead of the claimer and settlers (priority 49).
- Only one reserver is ever alive for a room. Raising the priority
  showed that a second could be made while the first was still walking.

## Limits

- W23S26 stays claimed. Nothing of the other player's was in the room
  when it was taken, and nothing of theirs has been seen since.
- Harvesting next door still goes by who is visible at the last look.
