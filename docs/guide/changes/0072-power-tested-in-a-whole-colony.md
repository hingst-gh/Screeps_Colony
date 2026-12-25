# 0072: Power tested in a whole colony

**What changed.** Only a test was added; the bot plays the same.

**Why.** The power bank fight is tested in a small hand-made world, because
the big simulator knows nothing about power. That left one gap: nothing
checked that the power processes work when they hang under a real colony with
the real spawn queue and the real creep runner.

**What the new test does.** It runs the whole bot in the big simulator.

- In a young room, "Bank ROOM" and "Power ROOM" say why they sleep (below
  level 8, no power spawn) and no "Operators" process exists.
- A level 8 room with a full storage and a power spawn is told of a bank in
  the highway room next door. The bank job starts, the spawn makes the healer
  before the attacker once the room's own creeps are served, and the crew
  walks into the highway room. No process may fall over on the way.

**What it showed.** The crew has the lowest spawn priority in the room, so a
room that is still short of its own haulers and builders serves those first.
That is intended: a bank is extra income and must never starve the room.
