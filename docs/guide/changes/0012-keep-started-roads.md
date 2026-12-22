# Change 12: a road that was started is finished and kept

## What you asked for

The two road gates could change their mind. The number of haulers moves
in whole creeps, so a road wanted at 800 spawn capacity could be "not
wanted" at 1,300, where one big hauler is enough. The part outside the
home room would then be left half built or wear away, and the energy put
into it would be wasted. You agreed that a road, once started, should be
finished and kept, and noted that roads help military movement too.

## What changed

- The gates now decide only whether a road is **started**.
- A road counts as started from the moment the bot picks it to build.
  The mark (`kept`) is stored with the remote source in Memory.
- A started road is finished before another road is begun.
- It stays wanted for as long as its source is worked: its hauler with a
  WORK part keeps being made, so tiles outside the home room are mended,
  and the crew is sized for the faster trip once the road is complete.
- `explain("Outposts <room>")` says "Road: kept because it was started"
  when the return with the road is now lower than without.

- If the source itself is given up, its road is no longer built or
  mended, as you confirmed. A road left behind wears away on its own.

## A choice that is mine

- A road that was already being built by the previous version counts as
  started.

## Where to change it

`src/processes/colony/OutpostsProcess.ts`, where `kept` is set, next to
the two gates.

## Limits and ideas

- The payback still has no upper limit. A long road to a weak source can
  take a very long time to repay itself; a maximum payback would be one
  number in `Tuning.ts` and one line in gate 2.
- A kept road is not un-kept if the route changes; the new route's
  missing tiles are simply built.
