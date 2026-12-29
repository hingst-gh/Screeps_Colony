# 0227: An old hauler is given only what it can finish

## What was seen

W26S23, ticks 75841950 to 75842400. The upgraders' container at 27,42 held 5 energy in five samples in a row while storage stood near 40,000; upgrading fell from about 22 points a tick to about 9, and a new standard upgrader was empty 249 of its first 417 ticks. A hauler died at 36,36 with 750 energy aboard.

That container is about 35 tiles from storage. A home hauler stopped taking loads only in its last 50 ticks, whatever the distance, so an old one was sent on a delivery it could not finish. Its load stayed promised to the container until it died, so nobody else was sent.

## What changed

A home hauler with under 200 ticks to live (`HAULER_OLD_TICKS`) is given only what it can finish:

- **no pickup** it could not reach with 50 ticks left to carry it on;
- **no delivery** it would die on the way to, counting two ticks a tile for a loaded hauler and 5 to spare;
- what it holds then goes to the nearest recipient within its reach, or **into storage**.

The far delivery falls to a younger hauler at once.

## What it costs

Nothing in energy. An old hauler does shorter jobs in its last ticks.

## Files

- `src/processes/colony/HaulingProcess.ts`, `src/config/Tuning.ts` (`HAULER_OLD_TICKS`, `HAULER_LAST_MARGIN`)
- `test/colony/Growth.test.ts`: one test, which fails without the rule

Not yet seen live.
