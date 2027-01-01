# 0246: Masons only for an enemy that stays at the rampart

## What was seen

At tick 75898319 a boosted wrecker came into W26S21 and the towers
killed it 12 ticks later. On the last tick it was seen the room
ordered a mason, a builder of 33 parts for mending a rampart under
fire.

## Cause

Masons were asked for on the first tick an armed enemy stood within 3
tiles of a rampart. A mason takes about a hundred ticks to make, and a
lone raider is dead in 11 to 29 (five live cases). Change 0242 fixed
the same thing for the extra haulers.

## What changed

Masons are ordered once an armed enemy has stood within 3 tiles of a
rampart for 30 ticks in a row (`MASONS_AFTER_TICKS`). In
`src/processes/colony/BuildProcess.ts`.

## What it costs

Against a real siege the first mason comes 30 ticks later. At level 6
the ramparts hold about 400,000; the strongest force the Sim Lab
played took 4,800 a tick off one, so 30 ticks cost 144,000 of one
rampart at the very worst, and the towers mend it meanwhile.

## How it was checked

The mason test in `test/colony/Siege.test.ts` now expects no wish
after 4 ticks and the wish after 30 more. The whole suite passed,
1,028 tests.

Not yet seen live. To check: no mason made for a raider that dies
within 30 ticks.
