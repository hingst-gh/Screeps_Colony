# Change 83: a siege remembers the defenders it met

Built ahead. Not seen live: no siege has been run, and none starts
until the owner names a room with `besiege`.

## Why

A sound defence makes its fighters only when the wall is touched. We
did that ourselves in the siege against us. The scout then sees an
empty room, the squad is sized for an empty room, and at the wall a
fighter steps into the rampart next to our wreckers.

The squad withdraws, which is right. But 1,500 ticks later the room
was looked at again, the fighter was out of sight again, and the same
squad was sent into the same fighter. In the simulator that cost
28,500 to 44,700 energy each time.

## What happens now

During a fight the process keeps the strongest set of defenders it has
seen there: how hard they hit from the wall, how hard at range, and
their bodies. For 20,000 ticks after that, every look at the room
counts those defenders unless stronger ones are in sight. The reason
shown says so: "counting the defenders met there at tick N: 750 a tick
from the wall, 0 at range; none of that in sight now".

So the second look gives the honest answer: a bigger squad if that
works, boosts if the room has them, outposts or waiting if not.

## How it was checked

A new test in the simulated world: a room behind a ring of ramparts, no
defender in sight. When our wreckers touch the wall, a creep of 25
ATTACK appears in the rampart beside them and is gone again when we
have left. The squad withdraws; at the next look no second squad is
sent, and the reason names the fighter. With the memory switched off
the same test sends the squad in twice.

More runs of this kind (`STRESS2=1`, printing only) are in the test
file. In them one creep was lost during a withdrawal under a tower and
a 25 ATTACK fighter together; that is noted, not fixed.

All 755 tests pass, and the build succeeds.

## Setting (Tuning.ts, a starting value)

| Setting | Value | Meaning |
|---|---|---|
| `SIEGE_MET_TICKS` | 20,000 | How long defenders met in a fight are counted when out of sight |
