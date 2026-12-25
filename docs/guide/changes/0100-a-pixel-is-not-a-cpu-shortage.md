# 0100: Making a pixel is not a CPU shortage

## What happened live
At tick 75761276 the bot made a pixel, which takes 10,000 out of the CPU
bucket at once. Thrift (`src/kernel/Thrift.ts`) looks at the bucket
every 100 ticks and gives up remote sources when it is low and lower
than at the last look. Its next look saw a low bucket that was lower
than before, took that for a shortage, and the home room gave up both
remote sources and sent 14 creeps home.

## What changed
- A look with a pixel made since the last look (`Memory.pixels.last`)
  compares nothing and changes no level.
- For 1,000 ticks after a pixel, only a fall of 300 between two looks
  counts as falling, so a bucket that is refilling and wobbles by a few
  points gives nothing up. A real drain still counts.
- `explain("Outposts ROOM")` now says when the number of remote sources
  was cut by thrift, instead of still showing the uncut number.

## Tests
`test/empire/Thrift.test.ts`: "does not take the drop from making a
pixel for a shortage".
