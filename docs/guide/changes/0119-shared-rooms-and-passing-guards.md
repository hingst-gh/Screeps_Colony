# 0119: Rooms shared with the league, and guards that only pass by

## Why
After change 0116 one of Psyche's guards walked through W29S25 and the
room was masked for 1,500 ticks. W29S25 is the room the owner settled
with the league as shared mining ground. We kept mining only because
we already worked it; after an Invader or a gap in the crew the mask
would have kept us out.

## What changed
- `share("ROOM")` and `unshare("ROOM")` keep a list of rooms outside
  the agreed ones that the league mines together with us. In such a
  room only a source one of their diggers stands at is left to them.
  `masked()` says so beside the room.
- A league member's fighters mask a room only once they were seen
  there for 100 ticks without a break. One walking through no longer
  counts.

## To do by console
`share("W29S25")`.

## Test
`test/conduct/LeagueMask.test.ts`.
