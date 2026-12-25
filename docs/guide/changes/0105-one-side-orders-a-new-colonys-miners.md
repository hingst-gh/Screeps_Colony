# 0105: One side orders a new colony's miners

## Why
Seen live in W29S24: six miners for two sources. The parent sent a
large miner for each source while the new colony's own spawn made
small ones for the same sources. The ones crowded out found no tile
and wandered over the border into W30S24, and the parent paid about
650 energy each for nothing.

## What changed
For every source of a young colony exactly one side orders miners:
- the young colony itself, once it has a spawn and its own small miners
  on the source's free tiles dig all the source refills (tiles x WORK
  of its best miner is 5 or more);
- its parent in every other case (no spawn yet, or a source with too
  few tiles for small miners).
Expansion marks the sources the parent serves in the young colony's
memory (`minersSent`); Mining there orders none for a marked source and
takes its own order back. A mark older than 50 ticks no longer counts,
so a parent that stops sending never leaves a source without miners.

## Test
`test/colony/Growth.test.ts`, "claims the room the owner named": ticks
with a parent-made and a home-made miner on one source fell from 2,984
to 420 of 9,000 (the rest is the handover).

## Not changed
All miners of a source are still given the container tile as their
standing spot; only the first can take it and the others dig from any
free tile beside the source. Two sources that touch the same tile count
that tile each.
