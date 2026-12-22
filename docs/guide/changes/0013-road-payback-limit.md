# Change 13: a road must pay back within 100,000 ticks to be started

## What you asked for

The first live figures showed both roads to the next room as wanted,
because the return with a road was the same as without, but with very
slow paybacks: 15,000 energy repaid in about 380,000 ticks, and 22,200
energy repaid in about 2.3 million ticks. You set a maximum payback of
100,000 ticks, about 5 days.

## What changed

- **Gate 2 now has a limit.** A road is only started when the energy
  still needed to build it is repaid by the road's gain within
  `ROAD_PAYBACK_MAX_TICKS` (100,000).
- **Roads with no energy gain wait too.** A road whose return only stays
  the same has nothing to repay its cost with, so it has no payback and
  is not started. Gate 1 is unchanged: it still calls such a road
  "wanted", and it is started as soon as it shows a gain that repays it
  in time.
- **Waiting roads are worked out again** every time the outpost plan is
  refreshed. Bigger creeps, a reserved room later, or tiles shared with
  a road that is already built can bring one under the limit.
- **Started roads are not affected.** A road that was started is still
  finished and kept, whatever its payback becomes.
- `explain("Outposts <room>")` says "Waiting: a road is only started
  when it is repaid within 100000 ticks" for a road held back this way.

## Where to change it

`ROAD_PAYBACK_MAX_TICKS` in `src/config/Tuning.ts`. The check is
`RemotePlan.paysBack` in `src/outposts/RemotePlan.ts`.

## Limits and ideas

- The payback counts only energy. The steadier deliveries and faster
  defenders you mentioned are not given a value, so a road that gains
  no energy never starts on those grounds alone.
- With the live figures today, neither road to the next room starts.
