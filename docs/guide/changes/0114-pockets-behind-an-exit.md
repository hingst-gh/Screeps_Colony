# 0114: An opening that leads into a closed pocket is found once and then avoided

## Why
A creep crossing a room walked to the nearest tile of the edge that
leads on, without knowing what lies behind it. In W26S23 the nearest
opening from the west leads into a pocket shut by the earlier owner's
walls. A scout and the claimer for W26S21 walked in and stood there.
The path search cannot help: it sees walls only in rooms one of our
creeps stands in.

## What changed
- A travelling creep remembers the edge tile it was carried in by.
  Once per room it checks that the edge leading on can be reached. If
  not, it writes the opening down (the whole run of open edge tiles
  around its tile), walks back out, and takes another opening.
- Every later creep leaves that opening out when it chooses where to
  cross, and stays off the edge until it is beside its chosen tile.
- The note lasts 20,000 ticks (`POCKET_MEMORY_TICKS`), since such
  walls decay or get taken down. It is kept in `Memory.pockets`.

## Limits
One creep still walks in once per pocket, which costs it a few ticks.
A room whose two edges are not joined at all inside it is not solved
by this: every opening gets written down and the creep falls back to
the old behaviour.

## Test
`test/movement/Pockets.test.ts`: the first creep backs out and crosses
by the other opening, the second never enters the pocket.
