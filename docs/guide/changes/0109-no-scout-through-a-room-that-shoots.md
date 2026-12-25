# 0109: No scout through a room whose owner may shoot it

## Why
After change 0106 a scout for the named room W26S21 walked into
W26S23, which another player owns with a tower, and died on its first
tick there. The way to W26S21 leads through that room, so every scout
sent would have died the same way.

## What changed
On the way to a named room a scout crosses a friend's room but never a
room owned by a player who is not cooperative. The named room itself is
still looked at (a scout steps in at the edge and leaves its note, as
happened: owner, level 3, one tower). A named room behind such a room
is held until the room in front changes hands; `explain("Expansion")`
says that no way leads there without crossing another player's room.

## Test
`test/expansion/NamedReach.test.ts`.
