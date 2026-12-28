# 0202: Work just across a room border

## What was seen

Live, tick 75823201, found by the go-live check. A remote hauler stood on W27S22 30,48 with 767 energy aboard and 1,062 ticks left, told to build a road site at W27S23 30,1, two tiles away across the border. It did not move. Two earlier haulers had stood on the same spot for their last 888 and 1,311 ticks and died loaded. About 930 energy lost in 2,600 ticks, and three haulers' work.

Cause: a creep may build from 3 tiles away, so it was told to walk "to within 3". The path search measures across the border, where the creep was already within 3, so the path was empty and the creep stayed. But the game only lets a creep build, repair or upgrade something in its own room. So it could neither work nor walk, for the rest of its life.

## What changed

- In the walking code (`Mover.go`): when the target is in another room, or the creep stands on an exit tile, the range is cut to what keeps the last tile inside the target's room and off its exit tiles: the target's distance from its room's edge, less one. For a site on the second row that means walking onto it.
- In the creep runner: a creep that works from an exit tile steps in while it works. Before, the game would have carried it back over the border every other tick.

This holds for every task with a range over 1: build, repair, upgrade, and fighters' moves that use the same walking code.

## Tests

`test/movement/Mover.test.ts`: "crosses the border for work just inside the next room, and does not work from the exit tile".
