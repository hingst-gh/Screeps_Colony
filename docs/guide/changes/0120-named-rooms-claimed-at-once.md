# 0120: A named room is claimed at once and settled in turn

## Why
W26S23 came free a day early and was chosen at once. The second named
room, W26S21, then had to wait until W26S23 stands on its own: one new
colony at a time. That rule protects the parent from feeding two sets
of settlers. A claim alone costs one creep of 650 energy, and it
secures a room that anyone in the zone could take meanwhile.

## What changed
- A room the owner named with `designate` is claimed while another
  young colony is still being built up. Rooms the bot picks by itself
  still wait.
- Young colonies without a spawn are built up one at a time, in the
  order they were claimed. One that has its spawn holds nobody up. A later one gets no settlers or miners until the one before
  it stands on its own, at the latest 10,000 ticks after its claim (a
  level 1 controller runs down in 20,000). `explain("Expansion")` says
  which room waits for which.
- Settlers are sent ahead of a claim only when no other room without
  a spawn is being built up.
- A named room somebody still owns is looked at every 300 ticks,
  whatever its timers say: the timers give the latest tick, and the
  owner of W26S23 left long before it.

## Risk
A claimed room without settlers has no safe mode and nobody in it.
Anyone may attack its controller. Inside the Respawn Area and with
the league around it that is a small risk for a few thousand ticks.
