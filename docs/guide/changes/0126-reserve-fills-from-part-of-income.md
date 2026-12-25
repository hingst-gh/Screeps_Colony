# 0126: The storage reserve fills from part of the income

## Why
When home's storage was finished it held 2,414 energy against a reserve
of 10,500, so extra upgrading stopped until all income had filled the
reserve. The owner wants the next Global Control Level as fast as
possible, and no enemy was near.

## What changed
- In quiet times (no enemy in the room, no war, no siege) the level
  kept back from upgrading starts at what storage holds and rises by 3
  energy a tick until it is the whole reserve (10,000 takes about 3,300
  ticks). Income beyond that is upgraded at once.
- With an enemy in the room, a war or a siege, the whole reserve is
  asked for again at once.
- Builders' limits on drawing from storage are unchanged.
