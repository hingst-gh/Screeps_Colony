# Change 14: two kinds of upgrader, and haulers stop dying loaded

Two things the live room showed about eight hours after remote mining
went in, and your design for the first. Neither is special to that room.

## 1. Energy was piling up unused

**Seen:** the drop-off container and the controller container were both
full at 2,000, the spawn had nothing left to make, and only 3 upgraders
were wanted.

**Your design:** upgraders come in two kinds.

- **The standard upgrader** is static, like a miner. Its body is all
  WORK except one CARRY and now **one MOVE** (it had two). At 550
  capacity that is 4 WORK for 500 energy. Once the container by the
  controller stands, it takes energy only from that container or from
  what lies right beside it, and never goes looking elsewhere.
  Its replacement is ordered early enough for the slow walk: with 4 WORK
  on 1 MOVE it needs 4 ticks a tile, and the lead is the time to make
  the body plus that walk from the spawn to the container plus a margin.
- **The excess upgrader** is for energy that piles up away from the
  controller. It has the balanced worker body (equal WORK, CARRY, MOVE),
  fetches energy wherever it lies in the room (piles, tombstones, ruins,
  containers, storage, but not the controller's own container), and
  tops up from loose energy beside its way.

**The budget.** Upgrading is budgeted in WORK parts, since one WORK
part puts 1 energy per tick into the controller.

1. Unused energy = what is in the room's containers and storage.
2. What is over a reserve of 500 (`EXCESS_RESERVE_ENERGY`) is to be
   spent within 300 ticks (`EXCESS_SPEND_TICKS`). That gives energy per
   tick, and so WORK parts.
3. Budget = one standard upgrader's WORK parts, plus those.

**Standard upgraders first, up to the standing room.** The most there
can be is the number of tiles from which a creep reaches both the
container (beside or on it) and the controller (within 3), so it can
take energy and upgrade without ever moving. Walls do not count, and the
tile nearest the spawn is left free so haulers can still reach the
container (`UPGRADE_SPOTS_KEPT_FREE`). Each standard upgrader is given
one of these tiles as its own and stands on it.

**Excess upgraders take what is left.** Only when the budget is more
than the standard upgraders at their maximum can hold. The leftover WORK
parts are counted as if each excess creep stood upgrading without pause,
as you set; they go on as few creeps as the spawn's capacity allows, up
to 6 (`EXCESS_UPGRADERS_MAX`) of at most 5 WORK, and no body is bigger
than its share needs.

Examples at 550 capacity, where a standard upgrader has 4 WORK and an
excess one at most 2:

| Unused energy | Budget | Standing tiles | Standard | Excess |
|---|---|---|---|---|
| 500 or less | 4 WORK | 8 | 1 | none |
| 3,800 | 15 WORK | 8 | 4 | none |
| 3,800 | 15 WORK | 2 | 2 | 4 with 2 WORK each |

The budget follows the stores: more upgraders drain them, the budget
falls, and fewer are wanted when the next one dies.

## Choices that are mine

- The reserve of 500, the 300 ticks, one tile kept free for haulers, and
  the limits of 6 excess creeps and 5 WORK on each.
- The budget always holds at least one standard upgrader, so the
  controller is never left alone.
- Excess upgraders do not take from the controller's container, and
  rank below standard upgraders, remote crews and builders at the spawn
  (priority 30).
- A standard upgrader no longer walks over to sign the controller; other
  creeps that upgrade still do.
- Upgraders already alive with two MOVE parts keep working until they
  die of age.

## 2. Remote haulers died on the way with a load

**Seen:** piles of energy and a tombstone in the remote room, away from
the sources, which points to haulers dying of age while carrying. This
was not confirmed by watching one die.

**Changed:** a remote hauler at home only sets out when it has a whole
round trip plus 30 ticks left (`REMOTE_TRIP_MARGIN_TICKS`). Otherwise it
stays home; the bot logs that once. Its successor is now ordered that
much earlier, so the source is not short a hauler meanwhile.

## Where to change it

- Upgraders: `UPGRADE_SPOTS_KEPT_FREE` and the `EXCESS_...` numbers in
  `src/config/Tuning.ts`; the arithmetic is `src/upgrade/UpgradePlan.ts`;
  the two kinds are directed in `src/processes/colony/UpgradeProcess.ts`;
  the standard body is in `src/creeps/Bodies.ts`.
- A wish can now ask for a smaller body than the room could make
  (`max` on a spawn request).
- Last trip: `RemotePlan.canFetch` and `RemotePlan.haulerLead` in
  `src/outposts/RemotePlan.ts`.

## Limits and ideas

- With most tiles around the container taken by upgraders, haulers
  have one tile to deliver from. If that proves a bottleneck, keep more
  tiles free with `UPGRADE_SPOTS_KEPT_FREE`.
- The standard upgrader waits when its container is empty. Haulers fill
  that container; if they fall behind, it idles and does not fetch.
- A hauler that stays home just waits out its last ticks. Recycling it
  at the spawn would give back part of its cost.
- The round trip is the forecast one. A hauler held up by traffic or
  swamp for more than the 30-tick margin can still die on the way.
