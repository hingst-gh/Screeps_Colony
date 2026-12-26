# 0132: The reserve level follows storage, and a room's first upgrader comes before remote crews

## Why
Live check after 0129: upgrading fell from 38 to 14 points a tick.
- Home's storage gained 1.5 energy a tick while the level kept back
  rose 3 a tick, so storage never caught up and the upgraders'
  container stayed shut.
- W29S24 had no upgrader, wanted 8 and held 5,200 unused: upgraders
  stood behind remote haulers in the spawn's order.
- W26S23 ordered a hauler while six stood idle: one busy tick counted
  as a backlog.

## What changed
- The level kept back in quiet times rises 1 a tick (was 3), and only
  while storage keeps up with it: when storage is more than 500 under
  it, the level stops until storage has caught up.
- When a room has no upgrader alive and wants one, that one is ordered
  ahead of remote miners and haulers (priority 47.5).
- A backlog of haulers counts only when, on average, fewer than half a
  hauler has been waiting.
