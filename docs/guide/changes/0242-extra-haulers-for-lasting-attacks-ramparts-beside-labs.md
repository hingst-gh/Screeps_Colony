# 0242: Extra haulers only for an attack that lasts; ramparts keep their share beside late buildings

## What was seen

Tick 75885719.

- W26S23: one Invader came in at 75885746. At 75885764 the spawn began a hauler of 2,250 energy, 132 ticks to make, "extra while an enemy force is near". Lone raiders there die to the towers in 11 to 29 ticks. The room's storage was at 1,600 to 6,300.
- W26S21: with storage over its reserve the builder was not waiting, so it built labs without a break (150,000 open) and the rampart line lost 14 hits a tick net, against the 87 a tick it needs to gain by Jan 11.

## What changed

- **Extra haulers for a room under attack are ordered once the attack has lasted 50 ticks** (`HAULER_SIEGE_AFTER_TICKS`). They are for the towers and the masons in a real siege, which lasts hundreds of ticks.
- **Ramparts get their 45% of each 200 ticks whenever only late buildings are open**, whether the builders are waiting for another room's terminal or not. Change 0239 gave them that share only while waiting.

## What to watch

- W26S21's line gaining at least 87 hits a tick; its labs slower by about half.
- No hauler begun within 50 ticks of a raider's arrival.

## Tests

- `test/colony/Level6.test.ts`: "orders extra haulers for a room under attack only once the attack has lasted" (fails without the fix).
- The rampart share beside late buildings has no test of its own; it reuses the rule tested in change 0239.
