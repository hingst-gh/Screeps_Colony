# 0112: Surplus remote crew is taken apart at the spawn

## Why
The owner asked whether the remote hauler numbers are too high. Live:
the count each source asks for is about right for 500-energy haulers
without roads (3, 5 and 3 at the home room against 3.8, 4.6 and 2.1 by
hand), and it falls as roads are finished, since the count is worked
out from the loaded walk tile by tile. What was too high is the number
alive: at W29S24 nine haulers and three miners sat on a source that
asks for two haulers and one miner. They were the crew of a source
that had been given up, moved over to the only source left, most of
them standing empty.

## What changed
- A creep whose source was given up goes to a source that lacks one
  like it. If none does it waits at home, and after 1,000 ticks
  without a source (longer than a room stays closed for an Invader) it
  is surplus.
- A source with two or more haulers beyond what it asks for, when no
  other source is short, gives up the oldest spare one. One extra is
  left alone: that is a replacement arriving early.
- Two miners on one source that both have more than 400 ticks left:
  the older is surplus.
- A hauler too old for another trip, which used to stand at home until
  it died, is surplus too.
- Surplus crew carries home what it holds and is taken apart at the
  spawn (`recycleCreep`), which gives back the share of its cost that
  its remaining life is worth. A hauler of 750 energy with 1,000 ticks
  left gives back 500.

## Tests
`test/colony/Outposts.test.ts`, "surplus remote crew". The simulator's
spawn can now take a creep apart.

## Not seen live yet
Watch for "surplus" and "Took ... apart at the spawn" in the decisions
of `explain("Outposts ROOM")`, and that no source falls below the crew
it asks for afterwards.
