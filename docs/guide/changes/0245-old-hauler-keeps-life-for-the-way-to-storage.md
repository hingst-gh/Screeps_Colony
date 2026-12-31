# 0245: An old hauler keeps the life it needs for the way to storage

## What was seen

At tick 75895034 in W29S24, after change 0244 was live, a home hauler
died of age with 750 energy aboard, five tiles from storage. It had
loaded 1,500 at storage with 53 ticks to live and handed it out 50 at
a time to extensions.

## Cause

An old hauler is given only a delivery it can finish (changes 0227,
0244). Each small delivery was a short hop and passed that sum. None
of them emptied the hauler, and nothing counted the way back to
storage with what was left. When storage itself was out of reach, the
hauler went on handing out until it died.

## What changed

For a hauler with under 200 ticks left, a delivery that would leave
energy aboard is taken only when its life covers the walk to the
recipient and on to storage, at two ticks a tile plus 5. Otherwise the
load goes into storage first. A delivery that empties the hauler is
judged as before. The same sum is made on every tick of the trip.

In `src/processes/colony/HaulingProcess.ts`.

## What it costs

In its last ticks an old hauler leaves some small deliveries far from
storage to a younger one. The successor is alive by then (it is
ordered ahead).

## How it was checked

A new test in `test/colony/Growth.test.ts`: a loaded hauler stands
beside an empty extension with exactly the life for the way to
storage. Without the rule it dies with 50 aboard; with it nothing is
lost. The simulator walks a loaded hauler one tile a tick, so the live
loss was larger than the test shows. The whole suite passed, 1,028
tests.

Not yet seen live. To check: home haulers dying of age with 0 aboard.
