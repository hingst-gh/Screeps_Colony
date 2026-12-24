# Change 49: what an earlier owner's buildings mean for a room we take

Built ahead, for the day we claim a room someone else lived in. Not
seen live yet; see "Built ahead, not yet seen live" in
`how-it-works.md`.

## Two facts from the game's engine

- The game counts every building of a kind in the room against our
  limit for that kind, whoever built it. Five extensions of an earlier
  owner at level 2 mean we may build none.
- We cannot fill, fire or spawn from another player's buildings, but
  we can take out what they hold, unless one of that player's ramparts
  covers the tile.

## The rules

1. **Take what they hold.** Energy in an earlier owner's buildings is
   a supply like a container: workers and haulers fetch it
   (`RoomView.loot`).
2. **Free a slot only when we need it.** A building of theirs is
   removed when all three hold: the level allows us that kind, we have
   fewer than allowed, and no slot is free because theirs fill them.
   One at a time, every 25 ticks (`LEFTOVER_SLOT_CHECK_TICKS`), the
   emptiest first. A tower of theirs in a level 2 room takes no slot of
   ours and stands.
3. **Nothing is thrown away.** One that holds more than 1,000 energy
   (`LEFTOVER_RUIN_ENERGY`) is emptied first; what a removed building
   still holds falls into a ruin that lasts 500 ticks, and haulers
   empty ruins. One that holds anything other than energy is never
   removed by the bot: `explain("Build ROOM")` says so and the owner
   decides.
4. **The first spawn** of a claimed room is no longer planned on a
   tile where a leftover stands.

This is the owner's rule for leftovers (keep them; remove only what is
in the way) applied to the plan itself: a slot we need and cannot use
is in the way. Walls and ramparts are untouched by this change;
change 44 covers them.

Not done: carrying minerals out of a leftover storage or terminal, and
an old extractor on the mineral at level 6 is covered by rule 2 only.
