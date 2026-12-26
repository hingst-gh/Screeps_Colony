# 0129: Haulers made and scrapped, a given-up crew left standing, storage filled first

## Why
The live check after 0127 found:
- W26S23 made remote haulers and took them apart 29 ticks later, again
  and again. A hauler near its end is replaced early, but the count for
  "too many" included the old one, and the only empty hauler at home
  was the new one.
- The crew of a source given up for unused energy stood at home for up
  to 1,000 ticks, some of them loaded.
- W26S23 could not spend its energy: at most six excess upgraders, and
  its 550 spawn makes them with 2 WORK each.
- Home's storage stayed at 0: haulers fill the upgraders' container
  before storage, so the reserve never got anything.

## What changed
- For "too many haulers at a source", one with less life left than its
  replacement's lead does not count.
- The crew of a source given up for unused energy is surplus at once:
  it hands in what it carries and is taken apart at the spawn. A crew
  waiting for another reason hands in its load while it waits.
- Excess upgraders are limited by WORK parts: a spawn too small for
  5-WORK ones may have up to 12 (was 6).
- In quiet times, while storage is under the level kept back for now,
  storage is filled before the upgraders' container (not when the
  controller's timer is low). Hauling says so.
- A room may hold five containers, and those left by an earlier owner
  count. When the room is full and the upgraders' container by the
  controller cannot be built, a container that serves no source,
  drop-off point, controller or mineral is taken down, the emptiest
  first, once it holds at most 1,000 energy and nothing else. W26S23
  had five (three of the earlier owner's in use or not, one of ours),
  so its upgraders had no tile to stand on.
