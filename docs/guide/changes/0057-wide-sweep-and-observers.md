# Change 57: the wide scout sweep, no room off limits, and observers

Asked for by Drenin on 2026-12-24: "I think we undervalue cheap intel
gathering and could learn a lot. We should also be able to sweep and
explore ally rooms, so no room should be off limits for a quick scout."

## What was wrong

The bot only looked at rooms it had a use for: next door when it
wanted remote sources, a few more while it wanted a room to claim. A
room where armed players had been met was never looked at again while
marked unsafe, and a room another player owned only every 30,000
ticks. Anything further off was never seen. The bot had no code for
observers.

## What changed

**The wide sweep.** From controller level 2, one scout (a single MOVE
part, 50 energy, 3 ticks of spawn time per 1,500) walks every room
within 5 rooms that the game lets us into, nearest first, and comes
round again after 20,000 ticks. It pauses while the colony is under
threat. Its wish sits at priority 44: behind miners, haulers, builders
and remote crews, ahead of upgraders, whose wish is rarely all met.

**No room off limits.** The rule "never send a scout into a room marked
unsafe" is gone. Every room is looked at; what differs is how often:

- a league member's or ally's room: every 6,000 ticks when the colony
  has a use for it, every 20,000 in the sweep;
- any other player's room, or one where armed players were met: every
  30,000 ticks, because the scout may be shot.

A scout may now walk through a room a player owns. It prefers the way
round: slightly for a friend's room, by up to 8 rooms for a stranger's
or a Source Keeper room. All other creeps keep out of owned rooms as
before. A scout with nothing left to look at walks home instead of
standing in somebody else's room, so it is never in a league member's
way.

A scout sent to a room is remembered. If it dies on the way, the room
is not tried again until the same wait has passed, so a room that
shoots scouts costs 50 energy per wait and no more.

This is about looking only. Which rooms we may claim or harvest is
unchanged.

**More written down per room.** Controller level, towers, spawns,
stored energy and the end of safe mode for owned rooms; the mineral;
power banks; portals. A list of the last 40 changes: a room claimed,
lost or changing hands, a new level, safe mode, a new reserver, a power
bank. `explain("Intel")` now starts with every player seen and their
rooms, then the latest changes. Notes not refreshed for 150,000 ticks
are dropped, to keep Memory small.

**Observers.** At level 8 the Build process places an observer near the
spawn. A new process, Observer, points it every 10 ticks at the room
within 7 rooms that has gone unseen longest, and notes what it shows a
tick later: 224 rooms in about 2,240 ticks, across zone walls, with no
creep. Scouts are no longer sent to rooms an observer covers. Other
code can ask for a room at once with `ObserverProcess.ask(room)` (up to
10 rooms away). Nothing uses that door yet; it is there for sieges and
lookouts.

## Why these numbers

- Range 5: about 60 rooms, 12 KB of Memory, one scout's life per round.
- 20,000 ticks: a room's owner and level change over days, not hours.
- Observer range 7, not the game's 10: 224 rooms keep every note
  fresher than a scout would (2,240 ticks) for one intent in ten ticks
  and about 45 KB of Memory. Range 10 would be 440 rooms.

## Not yet seen live

The observer (level 8), and a scout crossing a league member's room.
Both are in the table at the end of how-it-works.md.

## Tests

`test/colony/Scouting.test.ts`: the sweep waits for level 2, one scout
sees a free room, a player's room with its level and tower, and the
room behind it, and does not stay in the player's room; route costs for
scouts and the unchanged rule for other creeps; how long each kind of
room waits; the observer is placed at level 8, sees a room no creep can
reach, and picks asked-for rooms first.
