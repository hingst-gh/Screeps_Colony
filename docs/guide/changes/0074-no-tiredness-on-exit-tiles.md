# Change 74: the simulator no longer tires creeps on exit tiles

A correction to change 71, found by reading the game engine's movement
code (`processor/intents/movement.js`).

## The rule

A step from inside a room onto an exit tile costs no tiredness, and
clears what the creep had. So a creep always arrives in the next room
free to step on, however heavy it is.

## What was wrong

The test simulator charged the usual tiredness for that step. A loaded
hauler then arrived next door tired, could not step off the edge and
was carried back once. Change 71 described that as the game's rule. It
is not: it was the simulator's mistake. Nothing in the bot depended on
it.

The simulator now follows the engine, and the test counts any creep
carried out and straight back as a bounce, tired or not. Remote miners,
haulers, reservers and scouts still show none in 9,000 ticks.

The simulator's direct `move` also carried a creep across the middle of
an edge at once, on top of the end-of-tick carry added in change 71.
It now leaves that to the end of the tick.

## Tests

`test/colony/Borders.test.ts`.
