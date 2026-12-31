# 0243: Waiting builders mend throughout, and two builders over the reserve

## What was seen

At the 10:17 AM check on December 31 (tick 75890837) two rampart lines
rose more slowly than they must to reach their height by January 11,
when the Respawn Area walls fall: W29S24 46 hits a tick against 64
needed, W26S21 47 against 87. Both rooms had one builder.

## Cause

Two rules met.

1. While another room's terminal has the turn, a room's builders leave
   its late buildings alone as long as storage is under the reserve.
   Such a builder mended ramparts for 45% of each 200 ticks and stood
   idle for the rest.
2. A room in that position was kept to one builder (change 0238),
   because a second one would stand by the sites. But the rule did not
   look at storage. With storage over the reserve the builders do
   build, whoever's turn it is, and the room still had one builder to
   share between labs and ramparts. W26S21 held 45,530 against a
   reserve of 40,500.

## What changed

- A builder that waits throughout mends ramparts the whole time.
- The limit of one builder holds only while storage is under the
  reserve. Over it the room asks for its usual two.

Both are in `src/processes/colony/BuildProcess.ts`.

## What it costs

A builder mending full time uses at most 5 energy a tick, in a room
whose storage is under its reserve. A second builder costs 1,000
energy and 45 spawn ticks each 1,500 ticks, in a room over its reserve.

## How it was checked

A new test in `test/colony/Level6.test.ts`: with another room's
terminal in turn, the room asks for one builder under the reserve and
two over it (fails without the rule), and the waiting builder spends
191 ticks on ramparts outside the old mending part against 95 before.
The whole suite passed, 1,026 tests.

Not yet seen live. To check: the two lines against 64 and 87 hits a
tick, and two builders in W26S21.
