# 0121: In a new room only one load goes to the controller before the spawn

## Why
The owner watched the settlers in W26S23 and did not see them put the
spawn first. At level 1 a new room sends energy to the controller
before anything else: 200 energy gives level 2 and with it a safe
mode, long before a 15,000 energy spawn could stand. That rule is
kept. But every settler followed it, so all of them walked to the
controller with their first load.

## What changed
At level 1 without a spawn, the settlers count the energy already
aboard creeps on their way to upgrade. Once that covers what level 2
still needs, every other load goes to the spawn site.

## Not changed
After level 2 the order was already: keep the controller from running
down, build (the spawn is first among sites), upgrade. Three settlers
stay: with two miners the room digs 20 energy a tick, and three
settlers can build three times that, so the spawn waits for energy,
not for hands.

## Measured
Simulator, room next door: the spawn stands at the same tick as
before (1,345 ticks after the claim): there the settlers arrive one
by one and energy is the limit. The gain is the first loads when
several settlers arrive together with full stores, as they do now
that they fill up at the parent's storage and leave ahead of the claim.
