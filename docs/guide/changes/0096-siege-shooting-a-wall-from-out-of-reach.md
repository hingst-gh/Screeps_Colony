# 0096: A siege can shoot a wall down from out of a rampart fighter's reach

Nothing changes in the live bot: the siege code runs only after the owner
names a target with `besiege("ROOM")`.

## Why

The usual defence of a walled room is a strong melee creep standing in
the ramparts. It cannot be hurt there, and it strikes whoever stands at
the wall: 25 ATTACK parts do 750 a tick, more than an unboosted squad
heals. Until now the siege answered "not possible" to such a room, or
went in, was struck and withdrew.

A melee creep reaches one tile. A ranged fighter reaches three. So the
wall can be shot down from two or three tiles away, where the fighter in
the rampart cannot strike at all. It is slow: a RANGED_ATTACK part does
10 a tick to a wall where a WORK part does 50.

## What the bot does now

When the wall-breaking squad is refused and the room has melee defenders,
the siege asks a second question (`SiegeProcess.decideShoot`):

- **Safe ground** (`EntryScore.safeGround`): every tile reached from the
  room's edge over tiles at least two from any wall or rampart.
- **What to shoot** (`EntryScore.shootNext`): a tower or spawn that can
  be reached from safe ground; else the wall tile nearest to one, then
  its neighbours. One open tile is no use: walking through it passes
  next to the ramparts on either side. Three or more in a row leave a
  lane down the middle that is out of reach.
- **How many** (`EntryScore.shootTotal`): all of that is added up. The
  squad is 2 to 6 ranged fighters (`SIEGE_SHOOT_MAX`) with healers and no
  wreckers, and it goes only if the walls fall within 60% of its working
  time (`SIEGE_SHOOT_SHARE`).
- **Walking**: the squad's creeps step only on safe ground, on the way
  in, between targets and on the way out (`SiegeAdapter.safeStep`).
  Where that ground is one tile wide, a moving creep changes places with
  a squad mate standing in its way.

Also changed: the time a squad is given to form up inside the room is
now counted from the first creep inside, not from when it set out next
door. A larger squad used to arrive with that time already spent.

## Limits, said plainly

- **Only where no tower fires** (none, or drained first). With a working
  tower the squad was turned back each time it filed through the gap, so
  the decision refuses those rooms and says why.
- **Low walls only without boosts.** Three unboosted fighters shoot about
  600 a tick. A ring of 60,000-hit ramparts (five tiles to open) takes
  about 440 ticks; 300,000-hit ramparts are refused.
- A defender who comes out into the open is shot, and the squad withdraws
  if it cannot kill it in time, as before. It does not run rings around it.
- Changing places is not shown by the simulator, where creeps may share a
  tile; it follows the game's rule that two creeps moving onto each
  other's tiles both succeed.

## Checked

- New test: ring of 60,000-hit ramparts, a 25-ATTACK creep that always
  stands in the rampart nearest to ours, no tower. Five ranged and
  healing creeps open the gap, destroy the spawn and walk home in about
  1,400 ticks; the defender lands no blow and nobody is lost.
- New tests for the two refusals (working tower; walls too strong).
- All tests pass.

## Added the same night

- This note was first numbered 0095, a number another change took at the
  same minute; it is 0096 now.
- Wreckers that are with a squad told to shoot (after a pull-back) wait
  where the squad came in. Before, they were sent to a tile beside the
  healers, which can be next to a rampart.
- Unit tests for the parts: safe ground, the choice of what to shoot
  (one gap, tile beside tile, then the spawn), the sum beforehand, and
  the squad's orders in the battle model.
