# 0060 Siege: the squad moves as a block; raids when the room cannot be taken

**What changed.** Three improvements to the siege code. All of it stays off
until you name a room with `besiege`.

**1. The squad forms up and the wreckers lead.** The simulator now has the
game's border rule in every siege test: a creep on an exit tile changes rooms
each tick, and a tired one is thrown back and forth. Under that rule a slow,
boosted squad arrived out of order, its healers reached the wall first, took
the tower's full fire, and the squad's own stop rule sent it home. Two fixes:

- The first group waits two tiles inside the room, healing, until its last
  creep is in (40 ticks at most), and only then advances.
- On the way to the wall nobody may be nearer to its place than the furthest
  wrecker is to its own. The wreckers carry the TOUGH, so they take the fire.

The test that failed under the border rule passes again, with no creep lost.

**2. Raids as the fallback.** When a named room can be neither entered, nor
drained, nor worn down from the border, a pair of raiders now goes for its
outposts meanwhile, and you are told. Before, the bot only waited. The switch
is `SIEGE_RAID_FALLBACK`.

**3. Raiders hold off a melee guard.** A guard that can only strike from the
next tile is kept three tiles away and shot first, as long as the raiders are
as quick as it is, not badly hurt, and shoot more than it heals. A guard that
shoots back and is stronger still makes them leave.

**Weighed and left out.** Wearing down a reservation with CLAIM parts and
breaking containers both come out near or under 1 of the defender's energy for
1 of ours; the numbers are in section 15.2 of the siege plan. Killing the
reserver does the first job for a few shots.

**How it was checked.** `npm test`, 86 siege tests among them, all under the
border rule. New ones: the pair kills a melee guard before the miner and never
comes nearer than three tiles; a stronger ranged guard is left alone; a siege
of a room that cannot be taken kills the outpost's miner without a creep
entering the room itself.
