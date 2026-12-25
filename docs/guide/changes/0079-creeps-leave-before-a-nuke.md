# 0079: Creeps leave the room before a nuke lands

## What changed

A nuke kills every creep in the room. Following note 0078:

- 300 ticks before the first landing, every creep of the colony that
  is in the room walks to a room next door and waits (`NukeShelter`,
  called for each creep before its task). A neighbour nobody else owns
  is preferred. Creeps of the colony that are outside carry on, except
  that a task leading back into the room waits.
- The spawn starts nothing new from 450 ticks before the landing: a
  creep still in the making when the nuke lands is lost.
- Five ticks after the landing tick the creeps take up their tasks again.

## Why

Without it a nuke costs the whole crew on top of the buildings, and the
room restarts from pioneers while an attack usually follows.

## Cost

About 300 ticks of the room's work per nuke. The room's towers still
fire; nobody refills them in that time.

## Settings (src/config/Tuning.ts)

`NUKE_LEAVE_TICKS` 300, `NUKE_RETURN_TICKS` 5, `NUKE_SPAWN_HOLD` 150.

## Not seen live yet

Played through in the simulator: the room empties, the spawn holds, and
the creeps come back.
