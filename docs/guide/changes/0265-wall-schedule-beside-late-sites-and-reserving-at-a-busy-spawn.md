# 0265: The wall schedule beside late sites, and reserving at a busy spawn

Two points from the live check at tick 75921600.

## 1. Late sites no longer stop the wall schedule

W26S23's line was 181,000 hits behind its schedule (rising 226 a tick
where 305 were needed) and got no help: three lab sites were open,
and the lower storage floor only applied with no site open. Storage
held 13,959, too little for the labs to be built, so the sites only
waited.

Changed in `BuildProcess`: the line counts as behind also while the
only open sites are late buildings or roads. The lower floor is handed
to builders while they mend (the part of each 200 ticks in which they
leave late sites alone) or when no site is open, so it pays for
ramparts and not for the labs.

## 2. A room is reserved at the lower bar whatever the spawn's load

Season rooms E5S22 and E4S23 stayed unreserved at "1.3, under the 1.5
needed" with the spawn 60% busy; remote income fell from 25.8 to 16.7
a tick. Note 0262 kept the lower bar (1.2) for a room reserved
already, but these had lapsed before it went live, and a room not
reserved was still held to 1.5 unless a fifth of the spawn's planned
time was free.

Changed in `ReservePlan.need`: the bar is 1.2 for every room (1.08 to
keep one). Why: reserved, those two rooms brought 1.9 and 1.8 times
their cost where the sums said 1.3, so the sums already carry the
margin the higher bar was meant to add. A spawn short of time drops
its weakest source; it does not leave the ones it keeps half used.

Open: the sums themselves should be corrected from measured loads.
