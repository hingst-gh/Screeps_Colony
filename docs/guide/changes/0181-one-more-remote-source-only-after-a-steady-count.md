# 0181: One more remote source only after a steady count

## Why

Live at tick 75810144: W26S21 worked three remote sources while its own line said "the income target asks for 2, the spawn's free time carries about 2 crews". Its first miner for the third source was made about 600 ticks after change 0177 went live, and its spawn was 76% busy (the limit is 70%).

The count takes the largest of three numbers: the income target, the sources already held, and what the spawn's free time carries. Because a held source is kept, a single tick in which the third number reads one higher is enough to take a source for good. Change 0177 made that number more honest, but it is still worked out from the room's spawn wishes of the moment, and it can read high for a tick or two.

Not proven: which tick did it at W26S21. The likely moments are right after new code is loaded and between a crew's death and its replacement being asked for, when the wishes of the remote crews are missing from the sum. The fix does not depend on which.

## What changed

- One more source than the income target and the sources held ask for is taken only when the spawn's free time has carried it for 100 ticks without a break (`REMOTE_MORE_STEADY_TICKS`). A single reading starts the wait; the first lower reading drops it.
- `explain("Outposts ROOM")` shows the wait: "one more is taken once the spawn's free time has carried it for 100 ticks without a break (N so far)".
- What the income target asks for, and sources already held, are not delayed.

W26S21 keeps its third source: it is held, and it is forecast to bring home 2.6 times its cost.

## Looked at and left

W29S24 after reaching level 5: storage fell from 22,260 to about 5,000, under its reserve, and one 15-WORK upgrader was made. Both are as designed. The energy went into the new extensions and links, which rank ahead of the reserve, and the one standing upgrader is kept so upgrading never stops.

## Tests

`test/outposts/OutpostPlan.test.ts`: "takes one more source only when the spawn's free time has carried it for a while without a break".
