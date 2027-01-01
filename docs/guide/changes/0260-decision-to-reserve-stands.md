# 0260: A decision to reserve a room no longer undoes itself

From the season server, room E3S22, ticks 659150 to 661145.

Seen: five reservers were made for E5S22 in 1,700 ticks (about 650
energy each). Each walked there, stood a while or not at all, and
walked home with life left. The room was reserved in 1 of 16 looks.
The log said "decided to reserve E5S22: 1.3 times the extra cost",
and 500 ticks later "under the 1.5 needed". The hauler count for the
room's source flipped with it. E5S22 brought 6,659 energy for 7,550
spent, before the reservers.

Cause: the return asked of a reservation is 1.2 while a fifth of the
spawn's time is free, and 1.5 otherwise. The decision itself orders a
reserver and a larger miner and hauler, which use up that free time.
So at the next look the bar was 1.5 (1.35 for a room reserved
already), the 1.3 no longer passed, the crew was withdrawn, the time
was free again, and the room was decided anew.

Changed:

- `ReservePlan.need`: a room reserved already keeps the lower bar
  while the spawn is not overbooked (free time at or above zero).
- `ReservePlan.held`, `RESERVE_DECISION_HOLD_TICKS` 1,500: a decision
  to reserve stands that long. Only a reason other than the return
  ends it sooner. The tick of the decision is kept with the room's
  entry (`at`).

Expected: E5S22 and E4S23 stay reserved once decided, their sources
give 3,000 a round instead of 1,500, and the 28 to 30 CARRY haulers
that went half empty come home full.

Tests: `test/outposts/ReservePlan.test.ts`, the bar for a reserved
room and "lets a decision to reserve stand for a reserver's life".
The wiring in `OutpostsProcess` has no simulator test.

Not changed: round trips there measure 278 and 239 ticks against 180
and 212 planned. The extra hauler rule (change 0250) covers paved
sources with one hauler and will act on the measured trip.
