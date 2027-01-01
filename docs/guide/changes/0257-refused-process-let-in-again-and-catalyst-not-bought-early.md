# 0257: A process refused for its cost is let in again, and catalyst is not bought early

Two faults from the live check at tick 75909210.

## 1. One long run shut a process out for good

Seen: "Walls W26S21" ran once at tick 75906758, the first tick after a
deploy. Planning the rampart line in a fresh heap cost 94 CPU. After
that it was skipped 2,487 times in a row with the bucket at 10,000. A
rampart lost in that room would not have been planned again.

Cause: the scheduler skips a process whose usual cost would push the
tick over its tier's limit. The usual cost is an average that only
moves when the process runs. At 94 against a limit of 60 it could
never pass, so it never ran, so the average never moved. Aging did
not help: one tier up the limit is still under 94.

Changed: each tick a process is skipped, its usual cost is counted 2 %
lower (`Profiler.fade`, `PROFILER_FADE`). From 94 it passes the normal
tier's limit (54 with a full bucket, less what the tick has used)
after about 30 to 50 ticks. If the next run is long again it waits
again, so a truly heavy process runs every few dozen ticks rather
than never. This covers every process that is not critical.

Test: `test/kernel/Kernel.test.ts`, "lets a process in again after one
very long run, instead of refusing it for ever".

## 2. Catalyst was bought long before the labs can use it

Seen: after change 0256 buying worked: eight purchases in 2,000 ticks,
2,251,213 credits. 1,073 catalyst at 882.7 and 1,228 lemergium at 529.7
took over 1.5 million of it. Catalyst only goes into the last step of a
boost, and the labs had just made their first 600 hydroxide.

Changed: a base mineral is bought only when the labs can use it now
(`MarketPlan.usable`): some reaction takes it together with another
base mineral, or with a compound the room holds 100 of. Lemergium
passes (lemergium oxide is a first step). Catalyst waits until a
compound for it to finish is in the room.

Not changed: a purchase may still use a fifth of the credits above the
reserve. The six other minerals are bought once, up to 3,000, and the
labs need them.

Test: `test/trade/Market.test.ts`, "wants catalyst only once a compound
for it to finish is in the room".
