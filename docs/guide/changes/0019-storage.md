# Change 19: storage and a reserve

## Why

The room reached controller level 4, which allows a storage. The bot had
planned the tile for it from the start, but had no code to build one, so
it could not keep a reserve: everything beyond what fits in a
2,000-energy container was spent on upgrading.

## What changed

1. **The storage site is placed** on the planned tile as soon as the
   level allows it. It costs 30,000 energy. While it waits, builders
   get energy before upgraders, as for a tower.
2. **Storage is the drop-off point once it stands.** Remote haulers and
   home haulers hand in there. Haulers take from it for the spawn,
   extensions, towers and the upgraders' container; builders and excess
   upgraders load there.
3. **The old drop-off container is retired.** It is emptied, no longer
   filled or mended, and wears out by itself. Nothing is destroyed.
4. **A reserve of 10,000 energy is kept.** Extra upgrading (more
   standard upgraders, excess upgraders) only spends what the room holds
   above the reserve. One standard upgrader always works.
5. With storage holding at least what the waiting spawn, tower or
   extension sites still cost, upgrading is no longer held back for
   them (the limit named in change 18).

## Where to change it

- `STORAGE_RESERVE_ENERGY` in `src/config/Tuning.ts`.
- Whether the storage site holds back upgrading: `BUILD_BEFORE_UPGRADE`
  in the same file.
- Placement: the storage step in `BuildProcess.plan`.

## Choices that are mine

- The reserve of 10,000. At about 22 income per tick it fills in roughly
  a thousand ticks once the storage stands, and pays for a full crew
  and a tower refill after a raid.
- Building the storage ahead of upgrading. The room upgrades slowly for
  the two thousand or so ticks that 30,000 energy takes.
- The old container is left to decay, not destroyed.

## Limits

- The reserve limits upgrading only. Builders and the spawn can draw
  storage down to nothing.
- Nothing uses the reserve differently under attack yet.
- Stage 3 changes nothing else yet (links, more outposts come later).
- In the simulator the storage site is placed on the planned tile, and a
  standing storage is filled, drawn from and replaces the container.
  Building it with 30,000 energy was not simulated. Not yet seen live.
