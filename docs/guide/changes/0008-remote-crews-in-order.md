# Change note 8: remote crews one source at a time

## Why

On the live room both remote sources were accepted at once, so the spawn
was asked for 2 miners and 6 haulers while the room earned 4 energy per
tick. Pioneers refill the spawn before they build, so the first
extension stopped: it went from 2,637 to 2,686 of 3,000 in 73 ticks and
then stood still. That extension is what allows a bigger miner at home.
Both miners were also made before any hauler, so what they dug would lie
on the ground and decay.

## What changed

Two rules, both about any colony, in `OutpostPlan.staffing`:

1. **One source at a time, nearest first.** A source that is short of
   creeps gets none ordered while a nearer source is short too. This
   holds even when it already has its miner.
2. **A nearly finished extension goes first.** A source short of creeps
   waits while an extension site needs less energy to finish than the
   creeps that source still lacks would cost.

A source with its full crew keeps getting replacements, whatever else is
going on. Which sources are chosen did not change.

## How to see it

`explain("Outposts <room>")` lists each waiting source with its reason,
for example "waiting until the source before it has its full crew".

## Where to change it

- The rule itself: `src/outposts/OutpostPlan.ts`, `staffing`.
- There is no new setting. The extension rule compares two numbers the
  bot already has: energy left on the site and the cost of the missing
  creeps.

## Limits and ideas

- A miner whose source is waiting keeps digging, and that energy decays
  on the ground until its haulers are made. On the live room this is the
  second source, for as long as the first crew and the extension take.
- The rule looks at extensions only. Towers and the drop-off container
  could be treated the same way if they turn out to be starved.
- Another way would be to let pioneers finish a nearly done extension
  before refilling the spawn. Not done here.
- Tested by 4 rule tests and the whole-room simulation, where a
  one-source room still puts more than 1.2 times as much energy to use
  with a neighbour as without. Not yet watched on the live server.

## Follow-up, shipped with change 9

On the live room a held-back wish stayed in the spawn's queue for up to
50 ticks (`SPAWN_REQUEST_TTL`), so one more remote hauler was made after
the rule said to wait. Outposts now takes a wish back the moment it is
held (`ColonyStore.withdraw`). Pioneers still fill the spawn before they
build, so the spawn is topped up once before building resumes; that is
left as it is.
