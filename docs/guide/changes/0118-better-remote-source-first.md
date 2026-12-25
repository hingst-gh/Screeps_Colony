# 0118: The remote source with the better return gets its crew first

## Why
Seen live at home: the spawn could not keep up with every remote
crew. All remote haulers had the same priority, so the queue served
them in no particular order: the weakest source (return 1.5, 103 tiles)
had its four haulers while a better one (1.9) had none and its miner
dug onto the ground.

## What changed
Remote miners and remote haulers get up to 0.8 of a priority step by
the rank of their source's return. The best source is served first
and the weakest last. The order between kinds of creep is unchanged:
any remote miner still comes before any remote hauler, and both stay
between settlers and sweepers.

## What follows
When spawn time is short, the weakest source runs dry of crew first.
A source with no creep alive is then no longer staffed until spawn
time is free again (change 0084), which is the wanted outcome.

## Not changed
Upgraders still wait behind remote haulers: remote energy is what
they would spend.
