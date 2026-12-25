# Change 79: two creeps after one digging spot no longer trade places

Found by the bug hunt in the simulator, not seen live.

## What went wrong

A source with one free tile beside it had a miner on that tile and a
pioneer that wanted the same tile. The walking code treated the miner as
"in the way, has nowhere to step" and had the two trade places. Next
tick the miner wanted its spot back, and the pioneer was the one in the
way. They traded every tick, each digging every other tick, and each
paying for a move order every tick.

The rule of change 67 was: an idle creep in the way steps aside to a
tile from which it can go on working, and with no such tile the two
trade places. Trading is right for a creep that has nothing to do. It is
wrong for a creep at work, because the trade takes it out of reach.

## Fix (`src/movement/Mover.ts`)

A creep at work is moved only to a tile from which it can go on working.
With no such tile it stays. The walker goes round, or waits and looks
again after 5 ticks, the same as behind a miner on its container.

A trade is still made where the creep at work stays in reach after it
(two builders side by side at one site, for example).

## A fault in the walking code is now said out loud

When the walking of one creep throws an error, that creep falls back to
the game's own `moveTo` for the tick so the others are not held up. That
fallback was silent, which hid a fault in the big simulator for hours
(every creep there fell back, so the new walking was never run by those
tests). Now the error goes to the log, at most once in 50 ticks
(`MOVE_FAULT_SAY_TICKS`), and `walking()` in the console shows how many
times it has happened since the code was loaded.

## Tested

`test/movement/Mover.test.ts`, "two creeps after one digging spot": over
40 ticks the miner never leaves its tile, nobody is pushed, and the
waiting pioneer gives fewer than 10 move orders. The test fails on the
old code. Full suite: 736 passed.
