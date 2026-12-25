# 0095 More remote sources only once those worked have paid for themselves

## What was seen live

After note 0082 the colony looked for 8 remote sources at level 2 ("the
spawn's free time carries about 8 crews"), while the two it worked had
brought home less than their crews cost, partly through faults since
fixed (creeps bouncing at the border, a room shut for 3,000 ticks after
an Invader).

## What changed

`OutpostPlan.proven(spent, got, ticks)`: once the spawn ledger covers
1,500 ticks and 2,000 energy spent on remote crews, those crews must
have brought home at least what they cost. If not, the colony looks for
no more remote sources than its income target asks for (or than it
already works). `explain("Outposts ROOM")` says "no more for now" and
gives both numbers.

## Why

The forecast decides which source is worth working. The books say
whether the forecast came true. Free spawn time is no reason to add
crews that lose energy.

## What to watch

The ledger covers about 2,000 ticks, so after a bad stretch the count
stays low for about that long.
