# 0149: Upgraders follow what storage holds

## What happened live

W29S22 (level 4, storage standing), 1,731 ticks to tick 75789941: 55,525
energy came in, creeps cost 23,250, upgrading took about 34,100.
Storage stood at 0. Three upgraders of 12 WORK each were alive, though
the room by then wanted one. Storage at 0 also held up the 16 ramparts
around the sources, which wait for 10,000 stored.

## Why

The upgrading budget is one standard upgrader plus one WORK part for
each energy a tick needed to spend "unused energy over the reserve"
within 100 ticks. Two things went wrong together:

1. **Unused energy counted every container.** The reserve is a level
   in storage (2,500 at the least in quiet times), but it was compared
   with storage plus the source containers plus the upgraders' own
   container. With storage at 0 and 3,000 lying in containers, the
   room was "500 over its reserve".
2. **Rounded up.** 500 over gave 5 WORK parts, and 12 + 5 parts on
   12-WORK upgraders was rounded up to a second upgrader, later a
   third. Each then works 1,500 ticks and takes 18,000 energy, for a
   surplus of 500. Three use 36 a tick where the room has about 19 a
   tick to spare, so storage never fills.

## What changed (rooms with storage only)

- Only what storage holds is weighed against the reserve.
- What storage holds over the reserve is spread over 500 ticks
  (`STORAGE_SPEND_TICKS`), not 100.
- A further standard upgrader is ordered only for a whole one's worth
  of budget. The remainder goes to excess upgraders, which are made no
  bigger than it needs.
- `explain("Upgrade ROOM")` shows what storage holds against the
  reserve.

Rooms without storage are unchanged: there unused energy lies in
containers that fill up, so all of it counts, over 100 ticks, rounded
up.

## What to expect

At W29S22 with about 19 energy a tick to spare: one 12-WORK upgrader
stays, about 7 a tick goes into storage, and a second upgrader is
ordered when storage is 6,000 over the level kept back. After that
upgrading again uses all the room can spare, with storage moving
around the level instead of sitting at 0. The level itself rises 1 a
tick toward 10,000 as before, which is what the source ramparts wait
for. The price is that about 6,000 to 8,000 energy is parked in
storage once instead of being upgraded at once.

## Limits

- The three large upgraders alive now work out their lives; nothing
  takes them apart.
- The surplus is still read from a stock, not from measured income.
