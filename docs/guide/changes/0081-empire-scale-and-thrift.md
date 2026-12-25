# 0081: The bot as an empire: what grows with rooms, and thrift when CPU is short

**Why.** The account has 60 CPU in the main world and 100 in Season 12, and
CPU is expected to limit growth before energy does. Until now every test ran
one colony. Nobody had looked at what happens with five.

**How it was measured.** `test/empire` puts several colonies of ours in one
simulated world: levels 8, 6, 4, 2 and 7, each with rooms to mine beside it,
added one after the other over 10,000 ticks, with every feature on. The
simulator cannot measure the game's CPU, so it counts what costs CPU in the
game: orders given to the game (0.2 CPU each), room searches, path searches,
walks through the whole creep list, the size of Memory, processes.

**What it found, at five colonies and 95 creeps.**

| | 1 colony | 5 colonies |
|---|---|---|
| Creeps | 14 | 95 |
| Orders to the game per tick | 12 | 76 |
| Path searches per tick | 0.02 | 0.14 |
| Processes | 30 | 126 |
| Memory, characters | 19,600 | 96,500 |

No process crashed. Orders, searches and processes grow in step with rooms.
Two things did not:

1. **Every colony walked the whole creep list about 32 times a tick** to
   find its own creeps. That is work growing with rooms times creeps: 95
   walks a tick at three colonies. Creeps are now sorted by colony once a
   tick (`ColonyStore.creeps`, and a new `ColonyStore.made` for the spawn),
   and it is 10.
2. **Memory grew by 19,000 characters a colony**, and the game reads and
   writes all of it every tick. The largest single piece was the sentences
   `explain("Outposts ROOM")` shows about each remote source, about 3,000
   characters a colony. They are written afresh every run, so they are now
   kept outside Memory. Five colonies: 81,000 instead of 96,500.

**Low bucket.** The run was repeated with a CPU limit just under what the
empire used. The scheduler did what it promises, skipping Scout, Minerals,
Trade and Deposits, but that changed nothing: nine tenths of the cost is
creep orders, the creep count stayed the same, and the bucket went to zero
and stayed there. In the game that means creeps left without orders every tick, or ticks cut off half way.

So there is now a thrift level (`src/kernel/Thrift.ts`, `thrift()` in the
console). While the bucket is under 4,000 and still falling, each level
takes one remote source off every colony, the worst first, and no crews go
to power banks or deposits. The crew of a source given up is not replaced,
and with less energy coming in fewer extra upgraders are ordered. When the
bucket is back over 7,000 the levels come off one by one. A low bucket that
is filling up again, as after a pixel, changes nothing.

In the simulator, with a limit 10 % under what four colonies used, the
bucket fell to 2,400, thrift went to level 2, the bucket filled again and
thrift went back to 0 within 3,500 ticks. With a limit 25 % under, thrift
stayed at level 4 (no remote sources) and the bucket recovered slowly.

**What it cannot do.** Thrift does not give up a room. With a limit under
what the home rooms alone need, the bucket stays empty. The Expansion
process already refuses a new room while the CPU account says there is no
room for one.

**Still open.** Creep memory (about 190 characters a creep, mostly the
sentences why() shows) and the spawn wishes (2,700 characters a colony) are
the next largest pieces of Memory. The Adoption check and the hauling
tally still walk the whole creep list once a tick for each colony.
