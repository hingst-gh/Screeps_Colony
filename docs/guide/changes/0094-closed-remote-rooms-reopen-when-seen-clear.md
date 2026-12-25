# 0094 Closed remote rooms reopen as soon as they are seen clear

## What the owner saw

W29S23 stayed shut for 3,000 ticks after our guards had killed the one
Invader there. Drenin: Invaders are once-in-a-while events, not a
persistent threat like players; and the wait is far too long anyway:
send a scout, decide from what it sees in the room and the rooms next
to it, and pull back again when enemies are seen.

## Cause

`Intel.observe` booked every attack on one of our creeps as a player's
attack, an Invader's too. The room then got the long player wait, and
the rule that reopens a room the moment it is seen empty of Invaders
did not apply.

## What changed

- `Intel.observe`: an attack by an Invader or a Source Keeper is not a
  player's. An Invader closes a room only while it is seen there.
- `ScoutProcess.checkClosed`: for every room the colony dug in during
  the last 5,000 ticks that is closed, one scout (key `check:ROOM`) is
  ordered at once, ahead of harvesters and defenders. After Invaders it
  looks at the room; after a hostile player's fighters also at each room
  next to it that can be entered. All clear: the danger mark is removed
  and the crew returns. Fighters seen: it keeps 5 tiles off and the
  round starts again when they are gone. A scout that is lost counts as
  enemies seen; the next is sent after 100 ticks. A room it cannot get
  into within 150 ticks does not hold the reopening up.
- A room closed again within `REMOTE_RAID_REPEAT_TICKS` (1,500) gets two
  rounds.
- `REMOTE_AVOID_PLAYER_TICKS` 3,000 to 750: now only the fallback for
  when no scout gets through.

## Checked elsewhere

Keeper rooms, power banks and deposits read the same danger mark, so
they are fixed with it. Home defence passes attacks to `Conduct.record`,
which already ignores Invaders.

## Tests

`test/colony/Outposts.test.ts`: an Invader that hits a harvester and is
killed; an Invader that dies unseen (open again in under 250 ticks, the
crew returns); a hostile player's raider that stays (closed, crew at
home) and then leaves (open again well inside 750 ticks).

## Not seen live yet

The scout's round after a player's raid. Watch `explain("Scout ROOM")`.
