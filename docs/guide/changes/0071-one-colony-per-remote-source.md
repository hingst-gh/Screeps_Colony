# 0071: One colony per remote source

## What changed

Each colony chose its remote sources by itself. With two colonies in
reach of the same source, nothing stopped both from sending a miner
there, and nothing moved a source from the colony that found it first
to one founded later and much nearer.

Now the Outposts process compares with our other colonies before it
counts a source as a candidate (`OutpostPlan.leaveTo`):

- A source another colony of ours works is left to it, unless this
  colony is nearer by more than 15 tiles of walking and the other has
  not started a road there.
- A colony that works a source gives it up once a nearer colony has
  taken it. Its crew is not replaced.
- A source nobody works is left to a clearly nearer colony that is
  still looking for one.
- If two colonies start on the same source in the same tick, the one
  with the road, then the nearer one, keeps it.

Each colony writes down its walking distance to every source that would
pay from there (`outposts.near` in its memory) so the others can compare.

## Why

Hauling distance is most of a remote source's cost. When a second or
third room is founded, the sources around it should move to it by
themselves, without any room list or console step.

## Setting

`REMOTE_SHIFT_MARGIN` 15 in `src/config/Tuning.ts`.

## Not seen live yet

It needs two colonies. Checked by tests of the rule and by the
simulator's second-colony run, where no source is worked twice.
