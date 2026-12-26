# 0136: A way round through the room next door, and spare haulers kept

## What was seen live (tick 75784429 to 75784887)
A guard sent to clear an Invader in a remote room came into a corner of
that room which has no way to the Invader inside the room: the way leads
out through the neighbouring room and back in by another opening. The
guard stepped over the border, was sent back, and bounced there for 450
ticks until it was moved by hand. Meanwhile all remote crews of the home
room waited at home, about 600 ticks.

In another room ten home haulers were made in 2,000 ticks (7,500 energy,
23% of the spawn's time) while others were taken apart as surplus.

## Why
- The guard walked straight at its target with the game's own `moveTo`,
  which may leave the room. Outside the room it saw no target, was given
  the order to travel back, came in on the same tile, and so on.
- A backlog of energy on the ground brings one extra hauler for 500
  ticks. When they ran out, the hauler was surplus and was taken apart;
  the next backlog made a new one.

## What changed
- `CreepRunner.wayRound`: a creep travelling to a named tile in the room
  it stands in checks once whether a walk inside the room reaches it. If
  not, it searches through up to three rooms (never a room of another
  zone or one marked shut), notes the edge tile that carries it back
  in, and keeps to that way until it is back inside. Nothing turns it
  round at the border meanwhile. Given up after 300 ticks.
- A guard looks every 20 ticks whether its target can be walked to
  inside the room. If not, it takes that way round instead of walking
  at the target. It still shoots what is in range on the way.
- A surplus home hauler is taken apart only when no backlog was seen for
  1,500 ticks, a hauler's lifetime. Until then the spare one waits, so
  the next backlog needs no new hauler.

## What to watch
- A guard in a divided room: one crossing out, one back in, then the
  fight. The decision line names the tiles.
- Home haulers made per 2,000 ticks in a room without storage should
  fall; a few more may stand idle.

## Tests
`test/movement/WayRound.test.ts`: a room cut in two by a wall; the creep
reaches the far half through the neighbouring room with exactly two
border crossings.
