# 0244: An old hauler's delivery is checked on every tick of the trip

## What was seen

At tick 75892996 in W29S24 a home hauler died of age with 1,250 energy
aboard, on the tile beside the upgraders' container. It had loaded
1,500 at storage 53 ticks earlier, got a delivery 12 tiles away with
about 34 ticks to live, then stood ten ticks beside storage and set
off with 18.

## Cause

Since change 0227 a hauler with under 200 ticks left is given only a
delivery it can finish, counted at two ticks a tile plus 5. That sum
was made once, when the delivery was given. Whatever delayed the
hauler afterwards was not counted.

## What changed

`HaulingProcess` makes the same sum on every tick while an old hauler
is on its way to anything but storage. When the delivery no longer
fits its life the task is dropped, and the ordinary rule gives it the
nearest recipient it can still reach, or storage.

## What is not known

Why the hauler stood ten ticks beside storage three times. The room
history does not show tasks. It costs little outside this case, so it
is left until it shows up in something else.

## How it was checked

A new test in `test/colony/Growth.test.ts`: a loaded hauler beside
storage holds a delivery further off than it has ticks to live. With
the rule the load goes into storage and nothing is lost; without it
the hauler keeps the delivery until it dies. The whole suite passed,
1,027 tests.

Not yet seen live. To check: home haulers dying with 0 aboard.
