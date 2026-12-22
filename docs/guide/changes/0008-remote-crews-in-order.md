# Change note 8: remote crews one source at a time

## Why

On the live room, the first hours of remote mining showed a likely
problem with the order of spending. Both remote sources were accepted at
once, so the spawn was asked for 2 miners and 6 haulers, about 2,400
energy, while the room earned 4 energy per tick. Pioneers refill the
spawn before they build, so the first extension, 363 energy short of
done, would have waited behind all of that. That extension is what allows
a bigger miner at home. This was a prediction from the go-live thread,
not something measured over a long watch.

## What changed

Two rules, both about any colony, in `OutpostPlan.staffing`:

1. **One source at a time.** Chosen sources are crewed nearest first. The
   next gets no creeps until the one before has its miner and all its
   haulers.
2. **A nearly finished extension goes first.** A source with no creeps
   yet waits while an extension site needs less energy to finish than
   that source's crew costs.

A source that already has creeps keeps getting replacements, whatever
else is going on. Nothing else about which sources are chosen changed.

## How to see it

`explain("Outposts <room>")` lists each waiting source with its reason,
for example "waiting until the source before it has its full crew".

## Where to change it

- The rule itself: `src/outposts/OutpostPlan.ts`, `staffing`.
- There is no new setting. The extension rule compares two numbers the
  bot already has: energy left on the site and the cost of the crew.

## Limits and ideas

- On the live room the first source's miner was already ordered when this
  was written, so rule 2 only affects the second source there.
- The rule looks at extensions only. Towers and the drop-off container
  could be treated the same way if they turn out to be starved.
- Tested by 3 new rule tests and the whole-room simulation, where a
  one-source room still puts more than 1.2 times as much energy to use
  with a neighbour as without. Not yet watched on the live server.
