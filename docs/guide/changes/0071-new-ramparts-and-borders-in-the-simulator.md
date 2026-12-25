# Change 71: a new rampart is kept alive, and the simulator learns two game rules

Found by adding two rules of the game to the test simulator and running
long games through it. Not seen live, but the first one fits the live
colony's present state (level 2, pioneers still building).

## A new rampart decayed away

The game builds a rampart with 1 hit and takes 300 hits off it every
100 ticks. A new rampart that nobody mends is gone 100 ticks after it
was finished.

Builders mend such a rampart first, and so do towers. But at level 2
the rampart over the spawn is often finished while pioneers are still
the only creeps that build, and pioneers had no such duty. In the
simulator the spawn's rampart was built at tick 1,886 and gone at
1,986; it was then built a second time once builders existed.

Pioneers now have the duty "shore": mend any of our ramparts under
2,000 hits, before building. It costs about 20 energy per rampart.

## The simulator carries creeps over borders

The game moves every creep that ends a tick on an exit tile to the
facing tile of the next room. A creep that then stands still is carried
back, and so on for good. The simulator did not do this, which is how
the border bounce fixed in change 61 got through the tests.

It does now, for our own creeps. It also counts every creep that is
carried out and straight back while it was free to move (`sim.bounces`).

What the runs showed:

- Remote miners, remote haulers, reservers, scouts, claimers and
  settlers: no bounce in 30,000 ticks with six rooms around the home
  room.
- (Corrected in change 74: an earlier version of this note said a loaded
  hauler is carried back once because it arrives tired. That was the
  simulator's mistake, not the game's rule. The game clears tiredness
  on the step onto an exit tile.)
- A creep called home just after it crossed (its source given up, its
  room no longer reserved) stands still on purpose and is carried home.
- Siege creeps that drain towers bounce on purpose.

## Ramparts decay in the simulator

300 hits every 100 ticks from the tick a rampart is built, as in the
game. Roads and containers in our own rooms still do not decay there. A
30,000-tick run with all three decaying showed the bot keeps roads and
containers above half health and no rampart is lost after the fix.

## A test that failed a deploy

One deploy run tonight failed although all 606 tests passed: the test
runner reports an error when one test holds its thread for over a
minute, and a long test of mine took 67 seconds on the deploy machine
(2.4 seconds elsewhere). That test and the new long ones now pause
briefly every 250 ticks so the runner stays in touch.

## Tests

`test/colony/RampartDecay.test.ts`, `test/colony/Borders.test.ts`.
