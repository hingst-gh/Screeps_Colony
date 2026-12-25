# Change 75: in a joint siege, our squad comes home when the ally has left

Built ahead from the simulator. Not seen live: no siege has been run,
and none starts until the owner names a room with `besiege`.

## What it does

The siege plan says of a joint siege: "Their stop is our stop." Until
now the squad fought on alone after the ally's creeps had gone.

During a siege with the goal "ally" the process now remembers when it
last saw a creep of an ally or league member in the room. Once it has
seen at least one, and then none for 200 ticks, it tells the owner,
calls the squad home and takes the room off the siege list. Going on
alone was not what was agreed; naming the room again with `besiege`
does that.

If no creep of the ally is ever seen there, nothing changes: the squad
was sized to stand alone and fights on.

The 200 ticks are meant to be longer than the gap between two of the
ally's waves (`SIEGE_ALLY_GONE_TICKS` in Tuning.ts, a starting value).

## How it was checked

One new test in the simulated world: a joint siege of a room with one
tower and a wall of 900,000 hits. The ally's creep leaves 30 ticks
after our squad first saw it. About 200 fighting ticks later the squad
walks home with nobody lost, the owner is told, and the siege memory is
gone.

All 721 tests pass, and the build succeeds.
