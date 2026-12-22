# Change 18: the tower first, and building ahead of upgrading

## What was seen

When the live room reached controller level 3:

- No tower was planned. The three open sites were all extensions, and
  with five more extensions allowed, the tower would have come after
  all of them, long after safe mode ended.
- Energy had become the limit. The drop-off container was empty and the
  builders had almost nothing, while five upgraders with 20 WORK parts
  between them emptied the container by the controller.

## Why

- Extensions were planned before towers, and both shared one limit of 3
  open sites, so extension sites used every slot. Builders also built
  extensions before a tower.
- Haulers filled the upgraders' container before the drop-off container,
  where builders load. That is right when energy is plentiful, and
  wrong when something important is waiting to be built.

## What changed

1. **A tower's site is placed as soon as the level allows a tower.**
   It no longer counts toward the limit of 3 open sites, which now
   covers extensions only.
2. **Builders build a tower before extensions.** One exception: a site
   that is at least 90% done is finished first, whatever it is, so the
   change of order does not leave an extension a few loads short.
3. **While a spawn, tower or extension site waits, the upgraders'
   container is filled last.** The drop-off container comes first, and
   energy is not carried from it to the controller unless it is full.
   Upgraders already alive use what is left over. The rule is lifted
   when the controller is close to losing a level.

## Where to change it

- The order of kinds: `BuildOrder.KINDS` in `src/build/BuildOrder.ts`.
- `SITE_NEARLY_DONE_SHARE` (0.9) and `BUILD_BEFORE_UPGRADE` (spawn,
  tower, extension) in `src/config/Tuning.ts`.
- The delivery priority: the demand list in `HaulingProcess.ts`.

## Choices that are mine

- A tower before all extensions of a new level, not only when safe mode
  is running out. It costs 5,000 energy, so the new extensions come
  later than before.
- Upgrading is squeezed, not stopped: upgraders are not retired, and no
  fewer are ordered. Their count already follows unused energy.
- Roads and containers do not hold back upgrading, only spawn, tower and
  extension sites.

## Limits

- Once storage exists it takes everything the higher recipients leave,
  so while such a site waits the upgraders' container gets nothing from
  haulers. Builders and the planned storage rules need a look then.
- Upgraders that are already alive stand idle part of the time until
  the sites are done.
- Checked in the simulator (a tower stands before the level's ten
  extensions do). Not yet seen on the live server.
