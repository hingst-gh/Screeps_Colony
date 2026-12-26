# 0155: Tests no longer read the machine's clock as CPU

## What was seen

A guard test failed in the deploy run of PR 257 ("expected 0 to be
greater than or equal to 2"), so that merge did not go live until the
next one did. Another guard test failed once in a full local run and
passed three times alone.

## Cause

The two-colony test harness (`test/helpers/empire.ts`) gave the bot
this machine's wall-clock time as its CPU reading. On a busy machine a
tick that took long looked like a tick over the CPU limit, the kernel
put processes off, and a test of what those processes do found nothing
done. Shown by making the clock run 40 times slower: three guard tests
fail, one with the very message from the deploy run.

Nothing was wrong in the squad chooser: the bot's code holds no random
numbers and no clock of its own.

## What changed

The harness counts CPU from what the bot did in the tick (orders,
searches, room finds), as it already did for the CPU-limit tests. The
time a run took is still measured by the clock and reported apart.

## Checks

The seven test files that use the harness: 17 passed, 2 skipped. No
bot code changed.
