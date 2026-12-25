# 0108: Remote haulers even out between sources

## Why
Live, after a room became a colony and was given up again, one remote
source had five haulers and another none, with 2,000 energy on the
ground there. New haulers were ordered for the empty source while the
spare ones walked half-empty rounds on the other.

## What changed
When a worked source has fewer haulers than it should and another has
more, one hauler of the second, standing empty in the home room, is
moved over. One a tick, and the move is written to the decisions of
`explain("Outposts ROOM")`.

## Test
`test/colony/Outposts.test.ts`, "remote haulers after sources changed".

## Not seen live yet
Watch for "Moved hauler" in the decisions and that no remote source
with a miner stays without a hauler.
