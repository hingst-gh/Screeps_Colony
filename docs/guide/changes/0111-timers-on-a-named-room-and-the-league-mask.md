# 0111: Timers on a named room, the way through a dead room, the league mask

## Why
- The owner named W26S23, which another player still owns but no longer
  defends (no spawn, no tower, no creeps; safe mode running). His
  decision: prepare, touch nothing, and take the room when its
  controller runs out. The bot should keep the timers itself and get
  ready by itself as the time nears.
- The way to the other named room, W26S21, leads through W26S23.
- The owner on league rooms: mask them, do not throw the data away,
  and make sure no energy is spent there again.

## What changed
**Timers.** At every look scouts note when an owned room's controller
next downgrades (`down`). From that and the level the bot works out
the tick the room has no owner (`ExpansionPlan.neutralAt`; engine rule:
after each downgrade the next comes after half that level's time).
For each named room that another player owns `explain("Expansion")`
shows owner, level, spawns, towers, safe mode end, next downgrade, the
neutral tick and the tick the claimer is ordered. All of it is worked
out afresh every tick from Memory, so a code upload or reset loses
nothing, and the dates move by themselves when a look shows a change.
An upgrade by the owner is written to the decisions.

**Looking more often.** A named room is looked at every 1,500 ticks;
one that is running down every quarter of the time left, down to every
300 ticks.

**The claimer leaves in time.** It is ordered so as to stand at the
controller 100 ticks before the neutral tick, if the last look is at
most 1,000 ticks old. It claims the tick the controller is free.
Nothing in the room is attacked. If the owner frees the room earlier
(respawn), the usual rule claims it at once.

**A dead room may be crossed.** A room another player owns, seen within
3,000 ticks with no tower and no spawn and no armed creep, no longer
blocks paths, scouts or settlers (`SafeRoute.dead`). That opens the way
to W26S21, which can now be claimed as a named room.

**League mask.** One check, `conduct/LeagueMask.ts`, says whether a
league member uses a room: they own or reserved it, dig at a source, or
a worker, claimer or reservation of theirs was seen within 6,000 ticks
(four creep lives, raised from 3,000). Remote mining asks it before a
crew is ordered and stops a crew that is there; scouts' notes and the
room's score stay. `masked()` on the console lists the masked rooms
with who, why and when the mask lifts. A room we share (W29S25) is
given up only for their digger at the very source. Claims already kept
out of a league member's room for 25,000 ticks and still do.

## Safe mode after such a claim (engine, checked)
When a controller goes neutral the engine sets a safe mode cooldown of
50,000 ticks on it, and a claim does not clear it. A room taken this
way gets its first safe mode at level 2 but cannot start it until that
cooldown is over, about 1.7 days. Until then it stands on towers,
ramparts and guards from the grown colony alone.

## Tests
`test/expansion/NamedReach.test.ts`, `test/outposts/OutpostPlan.test.ts`.

## Not seen live yet
The timer line for W26S23; a scout and then a claimer for W26S21
walking through W26S23; `masked()` naming W28S25.
