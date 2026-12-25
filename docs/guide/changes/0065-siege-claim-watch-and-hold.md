# 0065 Siege: the goal "claim" keeps watch until the controller is free

**What changed.** A siege with the goal "claim" used to end like any other
when the last tower and spawn fell. But the room is still its owner's until
the controller has run down to level 0, which takes days, and in that time
the owner can walk back in and rebuild. Now:

- The room stays on the siege list after it is beaten. The squad goes home.
- Every 1,500 ticks a scout looks in. `explain("Siege")` says how long the
  controller needs: what is left at its level, plus half the full time of
  every level below it (from the game's source). From level 4 that is up to
  65,000 ticks.
- If the owner's creeps or building sites are there, a pair of raiders goes
  back, shoots the creeps one at a time, and walks over the building sites,
  which removes them. With nothing left to stop for 50 ticks it goes home.
- If a tower or spawn stands again, or safe mode runs, the room is judged
  afresh like a new target.
- When the controller has no owner, you get "its controller is free" and the
  room comes off the list. The bot does not claim it: that is your decision
  and the expansion code's.

**Weighed and left out.** Hastening the controller with CLAIM parts: one
attack takes off 300 ticks a part and blocks the next for 1,000 ticks, so one
creep gives one attack. That is about 2.2 energy for each tick taken off, or
some 90,000 energy to shorten a level 4 room's wait from 65,000 ticks to
26,000. Waiting costs a scout now and then.

**Effect on the live bot.** None until you type `besiege("ROOM", "claim")`.

**How it was checked.** `npm test`. New test: the squad breaks the spawn, the
room stays listed and reports "free in about 35000 ticks"; a builder of the
owner's appears, a pair comes, kills it and goes home; the controller loses
its owner, the notification arrives and the list is empty.
