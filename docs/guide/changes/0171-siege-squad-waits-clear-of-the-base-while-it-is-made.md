# 0171: A siege squad waits clear of the base while it is made

## Why

Change 0170 limited the cost of a squad whose last creep never came. With the attacker's home room recorded, the Sim Lab found the cause, and it is a fault in the economy, not in the siege:

- The squad was told to wait within 6 tiles of the spawn. Ten creeps of 50 parts stood on the tiles between the spawn at 24,30 and the storage at 23,28.
- Two of the room's three haulers stood still among them for 200 to 300 ticks. Spawns and extensions held 1,281 of 12,900 energy, then 301, then 253, with 650,000 in storage.
- The room made only small creeps, then nothing for 200 ticks. The squad's own last wrecker could not be made either. When the squad left, the room recovered within 300 ticks.

The owner's rule is that a siege must not interfere with the room's normal work.

## What changed

- `SiegeProcess.waitingSpot(home)`: the squad waits round a spot 7 to 10 tiles from the spawn, chosen by the same rule idle haulers use (`Parking.spot`), but kept clear of every building, the sources and the controller, on ground with no road or building on it. On the recorded level 8 room that is 14,27: four tiles from the nearest building, ten from the spawn, no road within the waiting area. Worked out again every 1,500 ticks.
- `SIEGE_GATHER_STALL` 450 to 300 ticks (two creeps' making time): in the recording the squad had stopped growing at tick 4295, and by 4745 its oldest healer was too old to go one wrecker short.

## What to look for

- A gathering squad's creeps say "gathering for a siege, clear of the spawns and storage" and stand together away from the core.
- Spawn energy keeps filling while a squad waits.

## Checks

- New test: the squad's waiting creeps stand within 2 tiles of the spot, the spot is more than 3 tiles from every building, and no waiting creep stands beside one.
- The spot worked out by hand on the recorded room (above).
- Siege tests: 138 pass. Stress sets: 24 of 48 rooms taken, none lost.

## Limits

- Idle haulers and defenders use their own spots, which keep clear of sources and the controller only. Not changed here.
- Not yet replayed in the Sim Lab.
