# 0158: Rampart changes on hold

## Why

The owner said to wait with changes to the ramparts until the simulator
runs and the designs can be tested there against level 8 attackers and
every kind of attack. Change 0157 (one line round base and sources) had
been merged a minute before that word arrived; nothing of it had been
built.

## What changed

`SOURCE_LINE_HOLD` in `src/config/Tuning.ts` is true. While it is:

- sources are left out when the line is planned, so every room keeps
  the line it has, and a new room gets a line round its base as before
  change 0142;
- no rampart of a new line and none over a miner is started;
- `explain("Walls ROOM")` says that the matter is on hold.

Still in force from 0157, because they change no line: a plan made again
keeps the standing ramparts among lines of equal length, and one room
plans per tick.

## To lift it

Set `SOURCE_LINE_HOLD` to false and pick `SOURCE_LINE_SHIELD`. The rooms
then plan again at their next look and change over as 0157 describes.

## Follow-up the same hour

In W29S22 the new line planned by 0157 stayed in memory after the hold
went live: it is as long as the line round the base alone (23 tiles), and
the plan kept it as "standing". Nothing of it was built, since the hold
places no sites. On hold the plan now keeps to the ramparts that really
stand, so the planned new line is dropped.
