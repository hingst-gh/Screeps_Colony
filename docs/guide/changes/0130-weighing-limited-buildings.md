# 0130: Weighing a standing building against the one it blocks

## Why
The owner asked for logic that judges whether keeping a building of a
limited kind does harm. W26S23 showed both sides: the earlier owner's
containers at the two sources are worth keeping, the two that serve
nothing blocked the upgraders' container.

## What changed
- New `src/layout/LimitedPlan.ts`: when a room holds all the game
  allows of a kind and one we need cannot be built, each standing one
  is given a value (energy a tick that goes through it), and so is the
  blocked one. The least useful standing one is removed when the gain
  over 3,000 ticks is more than the new one costs to build.
- Never removed: one holding something other than energy. One holding
  more than 1,000 energy waits until it is emptied.
- Used for containers (0129's yes-or-no rule is replaced): a source's
  container counts 10 a tick (0 once the source has a link), the
  drop-off point all the room's sources (0 once storage stands), a
  mineral's 1 once an extractor stands, the upgraders' container what
  two standard upgraders spend.
- explain("Build ROOM") says why a container was kept, and the
  decision line says why one was taken down.

## Not yet
Our own links, extensions, towers and labs after a layout change. The
earlier owner's owned buildings are handled by the slot rule (0049).
