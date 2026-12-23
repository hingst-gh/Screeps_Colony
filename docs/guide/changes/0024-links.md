# Change 24: links, and tiles kept beside storage

## Why

Controller level 5 is about a day away in the first room and allows two
links. Carrying energy from storage to the controller takes hauler parts
and spawn time for every step of the way; a link does it for a flat 3%.
The tiles beside storage are also where the terminal has to go at level
6, and extensions would otherwise be placed on them.

## What changed

- At level 5 with storage, two tiles beside storage are set aside: one
  for its link, one for the terminal.
- A link by the controller is planned on the tile with the most standing
  room for upgraders. The pair is built when storage is 15 or more steps
  from it; closer than that, carrying is cheaper and none is built.
- A Links process sends energy from the storage link to the controller's
  link. Haulers load the storage link; upgraders draw from the
  controller's link and stand around it.
- Builders put links after storage and before roads.

## Choices that are mine

- The first pair is storage to controller. All energy still passes
  through storage, so the reserve and upgrading budget keep working.
  Links at sources can follow at level 6, which allows a third.
- The 15 step threshold comes from the arithmetic in "Links" in
  how-it-works.md. It does not count spawn time saved, so it errs toward
  not building.

## Limits

- Not seen live yet. Tested in the simulator with a far and a near
  controller.
- The distance is measured once, when the plan is made.
- Only one pair is used. Further links the level allows are not built.
