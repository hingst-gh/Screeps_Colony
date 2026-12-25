# Change 66: power banks found early, and the nearest room takes them

Built ahead for level 8, on top of change 62.

## What was wrong

A power bank lasts 5,000 ticks. The scouts look at a highway room every
3,000 ticks and the observer's round takes about 2,240, so a bank could
be half its life old before the bot knew of it. A bank found late needs
two or three pairs at once, or is lost. And a crew could be sent on a
note thousands of ticks old, to a bank someone else had half broken.

## What changed

- While a room is ready to work a bank, `Bank ROOM` asks the observer to
  look at each highway room in reach every 400 ticks.
- No crew is sent on a note older than 50 ticks while an observer can
  look again first. `explain("Bank ROOM")` says "the observer looks
  again before anything is sent".
- A bank being worked is looked at every 25 ticks until our crew stands
  there, so another player's crew arriving first is seen before ours has
  walked all the way.
- When two of our level 8 rooms could work the same bank, the nearer one
  takes it.
- The power spawn rests while the CPU bucket is under 2,000.
- `power()` also lists the power each room holds and any bank being
  worked.
- Looking for a bank now happens every 20 ticks, not every tick.

Without an observer in reach nothing changes: the scouts' notes are used
as they are.
