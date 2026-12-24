# 0050 Siege: nukes weighed, and power creeps answered

**What changed.** The siege code can now say whether a nuke is worth it, can
launch one on the owner's command only, and reads what a defender's power creep
is really doing. Nothing here acts by itself, and none of it can run today: a
nuker needs room level 8, and our zone is a respawn area until January 11,
where nukes neither launch nor land.

**Nukes weighed against creeps.** `siegeplan("ROOM")` now ends with a nuke
line for rooms of level 7 and up:

- The best tile: where one nuke destroys the most towers, then spawns, then
  storage and terminal. A rampart takes the damage first (10 million on the
  tile aimed at, 5 million on the 24 tiles around it); only what is left hits
  the building under it.
- The cost both ways, in energy: creeps alone, against the nuke (300,000
  energy and 5,000 ghodium) plus the smaller squad needed afterwards.
- One of three verdicts: cheaper with the nuke, not worth it, or "only works
  with a nuke, so it is yours to decide".
- A caution when the room stores much energy: the defender has the whole
  50,000 ticks of flight to raise ramparts over the tile.

On our own room the same line reads as a warning: where a nuke would hurt us
most, and how strong the ramparts there must be.

**Launching.** Only this console command launches, and only you type it:

```
nuke("ROOM")             says what it would do, launches nothing
nuke("ROOM", "launch")   launches
```

It refuses a room that is not on the siege list, a league member's room, a room
it cannot see, and any room or nuker inside a novice or respawn area. A launch
cannot be taken back, and a nuke kills every creep in the room, ours and
allies' too, so the first form says so before the second is typed.

**The squad around a landing.** Once a nuke of ours is in flight to a named
room, the siege there is planned for the room as the nuke will leave it. The
squad is made about 700 ticks before the landing, waits in the room next door,
and walks in the tick after. No creep of ours, the scout included, is in the
room when it lands.

**Power creeps.** Until now the scan only assumed the worst when a room had
power switched on. It now also reads what is seen:

- A tower shows the power on it; the squad is sized for that real figure
  (10% more damage per level) instead of the assumed 50%.
- A wall held untouchable is listed in `siegeplan`. The squad already changes
  to its second way in when a wall stops falling.
- A defender's power creep is a target for the ranged fighters whenever it is
  off a rampart. Killing it keeps it out of the fight for 8 hours.

**How it was checked.** In the simulator: a nuke over six towers under 3
million ramparts removes all six, under 6 million only the one aimed at, under
12 million none; the command launches only on the word, only at a listed room,
never at a league member or into a respawn area; with a nuke in flight no creep
is in the room at the landing and the squad then finishes the siege. All
figures are from the public game source. The lead time of 700 ticks and the
"stores much energy" line of 200,000 are starting values, not tested live.

**Not built.** Choosing between several nukers, more than one nuke on a room,
and counting an ally's nuke (theirs would have to be told to the bot by hand).
