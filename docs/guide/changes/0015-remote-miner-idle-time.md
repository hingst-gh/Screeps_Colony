# Change 15: a remote miner uses its idle time on its container

## What you saw

A remote miner stood still with its source dug out, 50 energy in hand
and an unbuilt container under it.

## Why it did that

Two rules met:

1. A remote miner was only allowed to build **one load (50 energy) every
   50 ticks**. That pace was chosen so that, while the container goes
   up, most of what is dug still falls for haulers to bring home.
2. The pace was a plain timer. It did not look at whether the source had
   any energy left.

So a miner whose source ran dry shortly after it had built a load just
waited for the timer, holding energy it was not allowed to use. A source
in a room that is not reserved holds 1,500 energy per 300 ticks, and a
miner with 3 WORK digs that out in 250 ticks, leaving about 50 idle
ticks in every 300.

## What changed

When the source is dug out, the timer no longer applies:

- **Holding energy, container not built:** it builds.
- **Holding energy, container damaged:** it mends it, whatever the
  damage (before: only under 90% health).
- **Holding nothing, container not built:** it takes a load from the
  pile at its feet and builds with that.
- **Holding nothing, container damaged by a full load's worth or
  more:** it takes a load from the container and mends it.

When the source refills it goes back to digging. While the source has
energy, the pace of one load per 50 ticks stays.

With 3 WORK a miner builds 15 a tick, but each load also costs it a
tick or two to pick up, so 50 idle ticks put about 400 energy into the
container. Added to the 250 the timer allows while it digs, that is
roughly twice as fast as before. This is calculated, not measured.

## Where to change it

`direct()` in `src/processes/colony/OutpostsProcess.ts`, the block that
starts "The source is dug out".

## Limits and ideas

- It only helps a miner that digs faster than its source refills. A
  2-WORK miner (300 spawn capacity) never runs its source dry, so for it
  nothing changes.
- Energy taken from the pile to build is energy the haulers do not
  bring home. That is the trade you asked for: the container first.
- Idle time is not yet used for anything beyond the container, such as
  the road tiles next to the miner.
- Not yet seen on the live server.
