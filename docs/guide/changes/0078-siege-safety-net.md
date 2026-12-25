# Change 78: an error in the siege code calls the squad home

Built ahead. Not seen live: no siege has been run, and none starts
until the owner names a room with `besiege`.

## Why

None of the siege code has run in the live game. Twice tonight a
mistake in it showed up in the simulator as a siege that silently stood
still: the step threw an error every tick, the kernel caught it, and
the squad would have been left in somebody else's room with no orders
until it died of age.

## What happens now

Each siege's step runs under its own guard. If it throws an error:

1. The error and the step it happened in go into the decisions of
   `explain("Siege")`.
2. After three such ticks in a row the siege is stopped: the owner is
   told once, with the error text; the room comes off the siege list;
   every spawn request of that siege is withdrawn.
3. The creeps walk home and are recycled at the spawn. This is done by
   a few plain lines that share nothing with the steps that may have
   failed. With no home room or spawn left they are removed instead of
   being left where they stand.
4. Other sieges, and the rest of the colony, are not touched.

A single failed tick followed by a good one changes nothing.

## How it was checked

One new test in the simulated world: in the middle of a fight, with
three or more of our creeps in the target room, the room scan is made
to throw on every call. The owner gets exactly one message naming the
error, every siege creep comes home and is recycled, and the siege
memory is gone.

All 732 tests pass, and the build succeeds.

## Setting (Tuning.ts)

| Setting | Value | Meaning |
|---|---|---|
| `SIEGE_FAULT_LIMIT` | 3 | Failed ticks in a row before the siege is stopped |
