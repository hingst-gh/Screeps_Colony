# 0127: Idle haulers, energy with nowhere to go, and a source given up and retaken

## Why
The owner saw idle haulers building up, high CPU for four rooms, and a
reserved room with an unharvested source. Live readings showed:
- W26S23 (level 2, no storage) held 12,000 energy unused. Four of its
  six haulers waited empty, 13 remote haulers kept bringing more, and
  it wanted 8 remote sources because its spawn had time for them.
- W29S24 stopped the far source in W29S25 and took it on again 430
  ticks later, ordering five new haulers; meanwhile nobody dug it.
  Both reservations stood at 1 tick, so any gap between two reservers
  ended them and halved the source.
- CPU was 35.7 of 60 with 92 creeps and a full bucket: nothing is lost
  today, but creeps that only wait cost CPU and spawn energy.
- After note 0126 home's storage ran down to 0.

## What changed
- Haulers, before storage stands: waiting haulers are averaged over 300
  ticks. While a whole hauler waits on average, one fewer is wanted (at
  most one dropped per 300 ticks). A backlog brings the extra hauler as
  before, and a dropped one back if it lasts 100 ticks. A hauler beyond
  the wanted number that waits empty is taken apart at the spawn.
- Remote sources, before storage stands: with 4,000 energy unused in
  the room no further source is taken on; with 8,000 one is given up,
  at most one per 1,500 ticks. Outposts says so.
- A worked remote source that stops paying is kept for 1,500 ticks
  before it is given up, so a short dip does not send its crew home.
- A standing one-CLAIM reserver's successor is ordered 60 ticks earlier.
- The quiet-time storage reserve (0126) is never under 2,500.

## Not changed
- Remote haulers waiting at their source for the container to fill:
  intended, the count follows the walk.
- CPU: no rule changed; the saving comes from fewer creeps.
