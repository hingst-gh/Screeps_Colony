# 0135: Remote haulers turn for home in time

## What was seen live
At ticks 75779476 to 75782281 remote haulers still died with a load aboard:
two of W29S22's with 458 and 398 energy, one tick from home, and three of
W26S23's with 182 to 252. Haulers of W26S23 also stood 376 to 762 ticks
beside a source and handed in only 207 to 864 each in that time.

## Why
A hauler's age was checked only at home, before it set out: enough life
for the walk out, the loaded walk back and a fixed 30 ticks. Nothing was
checked once it was away. A hauler that then waited beside the source for
its load to reach half, or met traffic, ran out of life on the way back.
The real walk is also longer than the tile count the plan uses.

## What changed
- Away from home, a hauler whose life is down to the loaded walk home plus
  a quarter (`REMOTE_RETURN_MARGIN`) plus 30 ticks turns for home at once
  with whatever it carries. One that arrives empty that late still takes
  what lies ready and then leaves. At home it is taken apart at the spawn
  like any hauler too old for another trip.
- The check before setting out counts the same quarter, so a hauler does
  not start a trip it would have to break off.
- A hauler holding part of a load beside the source carries it home after
  100 ticks of waiting (`REMOTE_WAIT_MAX_TICKS`). Before, it waited until
  half full, however long that took.
- `usage()` named reservers "a remote source no longer used". They now
  show as "reservers for ROOM", so their cost is visible as what it is.

## What to watch
- Haulers dying with energy aboard should stop. `haultrace` shows it.
- A source with a weak or missing miner now gets many small loads brought
  home instead of haulers standing there. That is more walking for the
  same energy; if it shows, the hauler count for that source is the thing
  to lower, not this rule.

## Tests
`test/colony/Outposts.test.ts`: over 4,500 ticks no remote hauler dies
with energy aboard, and an old one is seen turning home loaded. Two older
tests there looked at one fixed tick; they now count over the run, because
a first crew can have aged out at that tick while its successors wait for
an extension.
