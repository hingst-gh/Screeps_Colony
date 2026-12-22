# Change 14: spare energy gets used, and haulers stop dying loaded

Two things the live room showed about eight hours after remote mining
went in. Neither is special to that room.

## 1. Energy was piling up unused

**Seen:** the drop-off container and the controller container were both
full at 2,000, the spawn had nothing left to make, and only 3 upgraders
were wanted. Remote mining had nearly doubled income, and the rule for
extra upgraders (1 per 1,500 spare energy, at most 4) was too slow for
it.

**Changed:** 1 extra upgrader per 1,000 spare energy, at most 6
(`UPGRADER_PER_SPARE_ENERGY`, `UPGRADERS_MAX`). The rule balances
itself: more upgraders drain the containers, the spare falls, and fewer
are wanted when the next one dies.

## 2. Remote haulers died on the way with a load

**Seen:** piles of energy and a tombstone in the remote room, away from
the sources, which points to haulers dying of age while carrying. This
was not confirmed by watching one die.

**Changed:** a remote hauler at home only sets out when it has a whole
round trip plus 30 ticks left (`REMOTE_TRIP_MARGIN_TICKS`). Otherwise it
stays home; the bot logs that once. Its successor is now ordered that
much earlier, so the source is not short a hauler meanwhile.

## Where to change it

- Upgraders: the two numbers in `src/config/Tuning.ts`; the rule is in
  `src/processes/colony/UpgradeProcess.ts`.
- Last trip: `RemotePlan.canFetch` and `RemotePlan.haulerLead` in
  `src/outposts/RemotePlan.ts`.

## Limits and ideas

- A hauler that stays home just waits out its last ticks. Recycling it
  at the spawn would give back part of its cost.
- The round trip is the forecast one. A hauler held up by traffic or
  swamp for more than the 30-tick margin can still die on the way.
- Six upgraders need six free tiles beside the controller container;
  where there are fewer, the extra ones queue.
- Spare energy counts all containers, including what miners have just
  dug, so the count runs a little ahead of what upgraders can reach.
