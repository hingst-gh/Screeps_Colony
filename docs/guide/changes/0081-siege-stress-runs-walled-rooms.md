# Change 81: four faults found by besieging walled rooms in the simulator

Built ahead. Not seen live: no siege has been run, and none starts
until the owner names a room with `besiege`.

Until now the siege tests used a room with one rampart over the spawn.
This change adds runs against a room whose spawn and towers stand
inside a closed ring of walls, with one to three towers that are kept
fed. They found four faults.

## 1. A drain mistook healed hits for held fire

Healers that drain towers from the edge give up when "the towers hold
their fire". That was read off our creeps: nobody hurt for 100 ticks.
But a hit that is healed in the same tick leaves no mark at the start
of the next. Against towers that take more than 100 ticks to empty, a
drain that was working would have been called off.

Whether towers fire is now read off the towers' energy falling and off
the room's event log.

## 2. Towers fed as fast as they fire

A defender whose haulers refill the towers cannot be drained, and the
scout cannot always see that coming. Every 300 ticks of draining the
energy in the towers must now have fallen by at least 300, or the
drain is given up with the reason "its towers are refilled about as
fast as they fire", with the two numbers.

## 3. A failed drain was tried again at every look

A drain that was given up was forgotten. 1,500 ticks later the room
was looked at again and the same healers were made again: 7,200 to
16,200 energy each time in the runs. A drain that was given up is now
not tried again at that room for 20,000 ticks, and the reason is shown
in `explain("Siege")`.

## 4. After the first wall fell, the squad walked to a second wall

A plan holds the best way in and one alternative. When the first wall
was broken, the squad took the alternative and marched along the wall
to break a second one, instead of walking through the hole. On the way
a healer with no place in the new formation stayed where it was, alone
and under fire, and the squad had to pull back.

Now, once any wall of the plan has fallen, the ways in are scored
afresh, so what lies behind the hole is the next target. And a healer
for whom the formation has no tile stands behind the other healers
instead of staying put.

## What the runs say

| Room | Home energy | Result |
|---|---|---|
| Ring of walls, 1 fed tower | 5,300 | Taken in about 1,400 ticks, nobody lost, one wall broken |
| Ring of walls, 1 fed tower | 3,300 | Not possible; drain given up after 300 ticks, once |
| Ring of walls, 2 or 3 fed towers | 3,300 or 5,300 | Not possible without boosts; drain given up once |

This fits the earlier finding: without boosts, two or more working
towers that are kept fed are out of reach.

## How it was checked

Two new tests: the ring of walls with one fed tower (taken through one
hole, no pull-back, nobody lost), and three towers refilled every 25
ticks (the drain is given up for the right reason, and not repeated).
The test world now writes tower shots to the room's event log. The
24 stress runs stay in the test file and run only with `STRESS=1`;
they print results and assert nothing.

All 747 tests pass, and the build succeeds.

## Settings (Tuning.ts, starting values)

| Setting | Value | Meaning |
|---|---|---|
| `SIEGE_DRAIN_CHECK_TICKS` | 300 | How often the towers' energy is compared |
| `SIEGE_DRAIN_MIN_FALL` | 300 | Least fall in that time for the drain to go on |
| `SIEGE_DRAIN_AGAIN_TICKS` | 20,000 | No second drain at that room before this |
