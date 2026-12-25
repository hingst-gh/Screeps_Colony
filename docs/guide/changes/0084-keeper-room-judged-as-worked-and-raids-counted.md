# Change 84: a keeper room is judged as it is worked, and raids are counted

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## Two loose ends in the return forecast

**The hunter's cost was spread over sources that might not be worked.**
A keeper room is judged whole: its best sources, as many as the colony
wants, carry the hunter between them. But the choice among all remote
sources comes afterwards, and other sources can take some of those
places. A room judged with three sources could end up with one, which
then carried a hunter it could not pay for.

Now, after the choice, each keeper room is judged once more with the
sources it actually got. If those do not carry the hunter, the room is
left and the places go to the next best sources. `explain("Outposts
ROOM")` says "only N of its sources would get a place, and they do not
carry the hunter".

Not covered: sources that are chosen but then wait for spawn time. The
measure of free spawn time turned out too cautious to judge by (it
said no crew fits where three were made), so that case is left as it
was.

**The share of income lost to Invader raids was a guess** (a fifth).
The Keepers process now counts, for every keeper room it works, the
ticks the room is unsafe, including a room a raid took off the list
for as long as it stays unsafe. After 20,000 room-ticks the counted
share replaces the guess in the forecast, held between 2 percent and
one half. `explain("Keepers ROOM")` shows the count from the first
tick.

## Checked with

- `test/keepers/KeeperPlan.test.ts`: the counted share and its bounds.
- Both keeper room scenarios (level 6 with a pair, level 7 with one
  hunter, Invaders walking in) pass unchanged.
