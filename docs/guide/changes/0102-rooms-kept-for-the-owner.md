# 0102: Rooms kept for the owner to place, and one young colony at a time

## What changed
- `keepRooms(n)` on the console (stored in `Memory.keepRooms`): the bot
  leaves n of the account's rooms unclaimed. With n = 1 at Global
  Control Level 4 it stops at three rooms and the owner decides where
  the fourth goes. `keepRooms(0)` releases them; `keepRooms()` shows the
  number. A claim under way is dropped when the number is raised.
  `explain("Expansion")` says how many are kept.
- A young colony held because of an attack no longer sets the next claim
  free at once, only after the hold has lasted 3,000 ticks
  (`EXPAND_HOLD_FREES_AFTER`).

## Why
The owner plans the last room himself (W26S23 once it is free, or the
southwest). And seen live: an Invader walked into the first young
colony, which put it on hold, and that hold let the bot claim a second
room at once. The level 3 parent then fed settlers to two rooms and ran
dry. The exemption was meant for a siege, where a second room is a
refuge; an Invader lives 1,500 ticks and passes.

## Tests
`test/colony/Growth.test.ts`: "claims nothing by itself while the owner
keeps the remaining room to place himself".
