# 0073: CPU as a limit on new rooms; Source Keeper rooms and highways in the room score

## What changed

**CPU limit.** The only limit on founding rooms was the account's Global
Control Level. Now the Expansion process also asks the CPU account
(`CpuAccount.roomFor`, console `cpu()`): how many more colonies like the
ones we have fit under the CPU limit with a fifth kept free. At zero no
new room is sought, and `explain("Expansion")` says so. A claim already
under way is finished. Until the account has measured enough ticks it
gives no answer and nothing is held back.

**Room score.** Two things a room gains later are now counted:

- a Source Keeper room next door (three rich sources and a mineral once
  the colony can work it): 4 points;
- a highway within two rooms (deposits and power banks): 2 points.

For comparison a source in the room is 20 points and a mineral new to us
12. Both are read from the room's name, so they cost nothing.

## Why

A room that cannot be run within the CPU limit makes every room worse:
ticks are skipped and creeps stand still. And two rooms that look the
same at level 3 are not the same at level 7, when keeper rooms, deposits
and power are in reach of one and not the other.

## Settings (src/config/Tuning.ts)

`EXPAND_SCORE_KEEPER` 4, `EXPAND_SCORE_HIGHWAY` 2, `EXPAND_HIGHWAY_REACH` 2.

## Not seen live yet

The first choice of a second room will show the new terms in
`explain("Expansion")`.
