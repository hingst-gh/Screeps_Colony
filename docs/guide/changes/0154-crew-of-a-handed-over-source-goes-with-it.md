# 0154: The crew of a handed-over source goes with it

## What was seen

Tick 75792594, after W29S22 handed the W27S23 source to W26S23
(note 0151):

- W29S22's old crew, four haulers and a miner with 800 to 935 ticks
  left, stood at home with no task. W26S23 made a whole new crew.
- That miner was made 42 ticks *after* the source was dropped.
- A new hauler was made for another source of W29S22 while the four
  stood idle.
- At W26S23 the hauler count of the W27S22 source went 4, 2, 3 within
  about 150 ticks, and a hauler with 397 ticks left was taken apart.
  Note 0153 had covered one cause (a lapsed reservation); this dip had
  another, not identified.

## What changed

- **The crew goes over.** A remote miner or hauler whose source its
  colony no longer works, and which another colony of ours now has on
  its list, becomes that colony's creep and carries on at the same
  source (`OutpostsProcess.handOver`). The new colony's own surplus
  rule sorts out any double crew.
- **A place about to fall free is a place.** A creep without a source
  now also takes the place of one near its end whose replacement is on
  order, so the spawn makes one creep fewer.
- **Wishes are taken back** the tick a source is dropped.
- **The hauler count is steady.** It rises at once and falls only after
  the lower figure has stood for 500 ticks
  (`REMOTE_HAULERS_LOWER_TICKS`), whatever made it dip.

## Checks and limits

New test `test/outposts/CrewHandOver.test.ts`. The steady count and the
taken-back wishes have no test of their own. Not seen live. Why the
reserve decision for W27S22 was off between about 75791600 and
75791774 is still open; the live check now records the reserve line
when it happens again.
