# 0239: Waiting builders raise the ramparts; the last remote hauler must pay

## What was seen

Tick 75880627.

**Ramparts only decaying.** Since the evening of Dec 29, when the first terminal site was placed, all four rampart lines only lost hits, 3 a tick for each rampart. Weakest: W29S22 240,121 down to 181,341, W29S24 200,261, W26S23 224,001, W26S21 339,401, against a goal of 1,000,000 at level 6. The Respawn Area walls come down on Jan 11.

**A hauler that costs more than it brings.** Since change 0237 a paved source past about 65 tiles got a second hauler. At 69 tiles one road hauler carries about 9.5 of the 10 a tick dug; the second cost 2,250 per 1,500 ticks, 1.5 a tick, for the last 0.5. W28S22 brought 9.1 a tick as before for 7,550 instead of 5,200.

## Cause

- Builders that wait for a late building (changes 0233 to 0235) take no energy at all while they wait. With a terminal site open for days, and building ranked before mending in the rest of the time, nobody mended a rampart.
- The hauler count was rounded up: any remainder, however small, gave a whole hauler.

## What changed

- **Waiting builders mend.** In the last 45% of each 200 ticks (`LATE_SITE_MEND_SHARE`; 30% for the first hour, raised when the sums per room showed the two longer lines need 180 to 200 hits a tick), builders that are waiting for a late building fetch energy as usual and mend or raise ramparts below their goal; they do not build or upgrade with it. One 5-WORK builder gives up to 225 hits a tick this way. `explain("Build ROOM")` says so.
- **The last hauler must pay.** `RemotePlan.estimate` adds a source's last hauler only if what it brings over its life is at least 1.2 times what its place costs (`REMOTE_HAULER_MORE_RETURN`; the margin stands for spawn time and CPU).

## Why

- The owner's hold on rampart changes covers the layout; existing lines are to be kept repaired and raised. This restores that.
- All four lines to their goal cost at most 800,000 energy: about 3.4 a tick until Jan 11 plus 3.2 for decay, out of about 100 a tick net. The share is set to cover that with one builder a room and no more.
- Spawn time is the tight resource (W26S23 93% busy): a 44-part hauler for half an energy a tick is the first thing to give back.

## What to watch

- Lowest rampart per room rising; points a tick not falling by more than about 5.
- Hauler count per paved source back to one where one carries 9 or more; energy brought per tick there; W26S23's spawn busy share.

## Tests

- `test/colony/Level6.test.ts`: "leaves the income to storage and upgrading for part of the time while only the terminal is open" now also checks that ramparts are mended in the waiting time.
- `test/outposts/OutpostPlan.test.ts`: "adds the last hauler only where it brings more than it costs".
