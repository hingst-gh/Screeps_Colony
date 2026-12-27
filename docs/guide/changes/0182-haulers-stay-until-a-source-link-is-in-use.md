# 0182: Haulers stay until a source's link is in use

## Why

Live at W29S24, level 5, around tick 75812400. The link beside its far source was finished, and the hauler count dropped from 3 to 2 at once, because a source with a link was counted as needing no hauler. But the miner standing there was the old one, without CARRY. It dropped what it dug and never filled the link. Energy on the ground at the source rose from 374 to 4,026 in about 670 ticks with the container full, storage fell from 10,165 to 4,924, and the upgraders' container was cut off. It righted itself when the next miner, with CARRY, arrived.

## What changed

- A source counts as fed by its link only when the link beside storage stands (something has to receive) and a miner with CARRY is at the source. Until then haulers are counted for it as before.
- The same test is used where the room works out how much its upgraders take from storage.
- `explain("Hauling ROOM")` says when a source has a link that is not in use yet.

W26S21 is building its links now and is the next room this applies to.

## Tests

`test/mining/MiningPlan.test.ts`: "counts a source as fed by its link only with a receiving link and a miner that carries".
