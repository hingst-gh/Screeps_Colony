# 0249: Round trips are measured, and a small hauler takes what is left

## What was seen

W28S22's source, worked from W29S22 over a finished road, kept a full
container and a pile that came and went (847, 1,246, 225, 1,981).
Traced from room history on December 31: its one road hauler entered
the room every 190 ticks with 1,395 of 1,400 aboard, and the change
of haulers was on time. That is 7.3 energy a tick from a source that
gives 10. W27S23 and W27S22, worked from W26S23 at 66 and 69 tiles,
showed the same at the 10:17 PM check.

## Cause

The plan counted a round trip of about 147 ticks there (the walk both
ways and ten ticks to turn round) and so one hauler for 9.5 of 10 a
tick. Change 0239 then dropped the second full-size hauler, rightly by
those numbers: it would have cost 1.5 a tick for 0.5. The numbers were
wrong by 43 ticks a round.

## What changed

- Each remote hauler's round trip is measured, from one emptying at
  home to the next, and kept per source as a smoothed value. Trips
  under 20 or over 600 ticks are left out (a closed room, a fight).
- Where a paved source has only its road hauler and the measurement
  says 1 energy a tick or more stays behind, one more hauler is
  wanted, sized to the rest in sets of two CARRY and a MOVE, at most a
  full hauler, and only if it brings 1.44 times its cost in a life.
  For the case above: 5 sets, 750 energy, 2.6 a tick.
- The count is held 500 ticks after the need ends, like every hauler
  count, so it does not flap.

`RemotePlan.extraHauler` and `RemotePlan.lap`; wiring in
`OutpostsProcess` (`state.laps`, source memory `hmax`).

## What it is worth

About 2.6 energy a tick for each such source, for 0.6 a tick of body
and 15 spawn ticks each 1,500. Three sources show it now.

## Limits

Only paved sources with a single hauler are covered. The plan's own
round trip is not corrected, so forecasts for new sources stay
optimistic by the same margin.

## How it was checked

Unit tests in `test/outposts/OutpostPlan.test.ts` for the size, the
bounds and the smoothing. The wiring in the process has no test of
its own. The whole suite passed, 1,032 tests.

Not yet seen live. To check: after two rounds of each hauler, a small
remote hauler ordered for W28S22, W27S23 and W27S22, then no full
container with a pile beside it.
