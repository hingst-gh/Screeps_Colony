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

**How many excess upgraders, and how big:**

1. Unused energy = what is in containers and storage, not counting the
   controller's container.
2. Excess = unused energy over a reserve of 500 (`EXCESS_RESERVE_ENERGY`).
3. It is to be spent within 300 ticks (`EXCESS_SPEND_TICKS`), which
   gives energy per tick.
4. One WORK part puts 1 energy per tick into the controller, counted as
   if the creep stood there upgrading without pause, as you set. So the
   energy per tick is the number of WORK parts wanted.
5. As few creeps as the spawn's capacity allows carry those parts, up to
   6 creeps (`EXCESS_UPGRADERS_MAX`) of at most 5 WORK each.
6. The parts are shared out evenly, so a body is no bigger than the
   excess needs. With 2 energy per tick of excess, a room that could
   make 5 WORK still makes one creep with 2.

| Unused energy | Spawn capacity | Excess per tick | Creeps | WORK each |
|---|---|---|---|---|
| 500 or less | any | 0 | 0 | none |
| 1,100 | 1,300 | 2 | 1 | 2 |
| 4,000 | 550 | 11 | 6 | 2 |
| 4,000 | 1,300 | 11 | 3 | 4 |

A roaming creep spends part of its time walking, so it upgrades less
than counted. If the excess stays, the count stays or rises until it
does not.

## Choices that are mine

- **One standard upgrader** (`UPGRADERS_STANDARD`). You did not say how
  many. The old rule made up to 4 of them from spare energy; that part
  now goes to the excess kind. A static upgrader gets about twice the
  WORK for the same energy as a roaming one, so making the number of
  standard ones follow the room's steady income would be more
  efficient. Say so if you want that.
- The reserve of 500, the 300 ticks, and the limits of 6 creeps and 5
  WORK.
- Excess upgraders rank below standard upgraders, remote crews and
  builders at the spawn (priority 30).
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

- Upgraders: the `UPGRADERS_STANDARD` and `EXCESS_...` numbers in
  `src/config/Tuning.ts`; the arithmetic is `src/upgrade/UpgradePlan.ts`;
  the two kinds are directed in `src/processes/colony/UpgradeProcess.ts`;
  the standard body is in `src/creeps/Bodies.ts`.
- A wish can now ask for a smaller body than the room could make
  (`max` on a spawn request).
- Last trip: `RemotePlan.canFetch` and `RemotePlan.haulerLead` in
  `src/outposts/RemotePlan.ts`.

## Limits and ideas

- The standard upgrader waits when its container is empty. Haulers fill
  that container; if they fall behind, it idles and does not fetch.
- A hauler that stays home just waits out its last ticks. Recycling it
  at the spawn would give back part of its cost.
- The round trip is the forecast one. A hauler held up by traffic or
  swamp for more than the 30-tick margin can still die on the way.
