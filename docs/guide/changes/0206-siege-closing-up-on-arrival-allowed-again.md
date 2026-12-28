# 0206 Siege: closing up on arrival is allowed again

## Why

Change 0205 gave no time to "close up" to a struck creep under 60% of
its hits. The replay showed that rule calling off both practice sieges
two ticks before the first wrecker would have worked. The ranged
fighter reaches the wall a few steps ahead of its healers, dips to about
3,000 of 5,000 hits under both towers, and is mended to full within
eight ticks. That dip is the squad arriving, not a fight being lost.
Nobody died, but no wall was touched either.

## What changed

The health condition applies only once the squad has settled at the
wall: after 30 orders to work at it, about ten ticks for three wreckers
(`SIEGE_SETTLED_WORK`). Before that a struck creep is given its time to
close up whatever its health, as before change 0205. The deaths that
rule was written for came after 145 ticks of work.

## Checked

The unit test now has the third case: a creep at half health before any
work at the wall closes up; the same creep after the squad has settled
makes it leave. 980 tests pass.

## Not known yet

Whether the level 6 fight now ends without losses. The replay is the
check. The walk rule of change 0205 has not been seen in a replay yet,
because no wall fell in the last one.
