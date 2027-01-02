# 0262: A small housekeeper, and reserved rooms are kept at a busy spawn

Two points from the live check at tick 75918940.

## 1. The hauler that keeps house is made small

Seen in W26S23: spawn 97% busy over 1,600 ticks, ramparts rising 85
hits a tick where 105 are needed. Of its four home haulers, all 2,250
energy and 132 ticks to make, the one that keeps house stood 64% of
its time beside storage.

Changed in `HaulingProcess`: when the room's standing count is three
haulers or more (not counting one added for a passing backlog or an
attack), it has storage and its spawn holds 2,300 (the large
haulers), one of them is asked for as a housekeeper of at
most 900 energy (`HOUSEKEEPER_ENERGY`: 12 CARRY, 6 MOVE, 600 a load,
54 ticks to make). It takes the job as soon as it stands. The count
of haulers is unchanged: one fewer full-size hauler is asked for.

Worth about 78 ticks of spawn time and 1,350 energy each hauler life,
a twentieth of that spawn's time.

At the change a room has its full-size haulers and no housekeeper, so
it makes the small one at once and is one over until a large one ages
out.

Test: `test/colony/Level6.test.ts`, "makes the hauler that keeps house
small, and gives it the job".

Found on the way: in a small room with storage capped at 3,000 a
housekeeper made for the job fed the upgraders' link so steadily that
storage stood at 0 and the builders idle (an older test caught it).
That is why it is limited to rooms with the large haulers. The
housekeeper also does not count as one of the "two haulers at work"
that let further haulers wait behind a remote miner.

## 2. A busy spawn does not end a reservation

Seen in the season room E3S22 after change 0260: with its remote rooms
reserved, remote income went from 14.6 to 25.8 energy a tick, and
what came home measured 1.9 and 1.8 times its cost. When the 1,500
tick hold ran out, both rooms were dropped again at "1.3 times the
extra cost, under the 1.5 needed", because the spawn was 91% busy and
a busy spawn raised the bar.

Changed in `ReservePlan.need`: a room reserved already keeps the lower
bar (1.2, times 0.9 to keep) whatever the spawn's free time. A spawn
short of time gives up its weakest source by the rule for that.

Test: `test/outposts/ReservePlan.test.ts`.

Open: the sum said 1.3 where 1.9 was measured. The estimate of what a
reservation adds is too low and should be corrected from measured
loads.
