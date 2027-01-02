# 0264: Nubs and notches in front of the line

Second part of the wall work after the owner lifted the hold. Built
ahead: no room's line is strong enough yet for it to start.

## What the test said, and what was wrong with it

Sim Lab, `/simlab/scenarios/walls-rooms/`. At equal energy the notched
design was the best in rooms A and C (inside after 264 and 223 ticks,
against 210 and 165 for the thicker line) and at level 7 (never
inside), and lost in room D (155 against 243).

Room D's record shows why. The squad's first target was the rampart at
9,47, the end of the line, struck from the tile it entered on. The
front there is the row beside the exit, where the game lets nothing
but roads and containers be built, so it had no nubs. And every
rampart of the notched layout held 352,000 where the thick one held
523,000, because the same energy was spread over line and nubs. The
squad met a thinner line with nothing in front of it.

So the fault was in how the layout was paid for. Nubs added on top of
a line that stands at its goal cannot leave it weaker anywhere.

## What changed

- `src/defense/NotchPlan.ts`: the tiles right in front of the line
  (outside it, touching a line tile straight on, where a rampart may
  be built and no building stands) are walked stretch by stretch; two
  of every three get a rampart, the third stays open. No nubs on a
  stretch shorter than 3 tiles, or where they would shut a way through
  the room that the line leaves open.
- `WallProcess`: from level 5, the nubs are planned whenever the line
  was planned (`colony.wall.b`), and their sites are placed, four at a
  time like the line's, once the line is whole, its weakest rampart
  holds four fifths of the goal, and no war or enemy force is on. Nubs
  of an earlier line that the new one has no use for decay.
- `BuildProcess`: the schedule on which ramparts rise (note 0263)
  begins again when the number of ramparts changes, so new nubs are
  raised over the time left and not all owed at once.

## What it costs

A nub is raised like any rampart, to the same goal: about 16,600
energy at level 6. A line of 31 to 40 tiles gets about 20 to 27 nubs,
so 330,000 to 450,000 energy a room, spread by the schedule, and 3
hits a tick of decay each.

## Not covered

- Not seen in the Sim Lab in this form (thick line with nubs on top,
  placed by the bot). Asked for.
- Defenders already take any of our ramparts as a post, nubs included.
  Whether standing on a nub is better than behind the notch has not
  been looked at.
