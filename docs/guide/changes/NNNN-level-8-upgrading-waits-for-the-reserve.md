# Change NN: level 8 upgrading waits for the reserve

Built ahead on 2026-12-24. Applies at controller level 8 only.

## What changed

At level 8 no new upgrader is made while the room's stores hold less
than the reserve (10,000 in storage, more when a siege is planned).
One is made again as soon as they are above it.

## Why

A simulated level 8 room with two sources and no remote sources dug
20 energy a tick and spent 27: 15 on upgrading, 8 on creeps, 4 on
repairs. Its storage sat near zero, with nothing left for towers in a
fight, the nuker, power or other rooms. Below level 8 one upgrader
always works because the room must grow. At level 8 upgrading only
raises the account level, so it is the first thing to wait.

## Limits

- An upgrader that is alive keeps working until it dies (1,500 ticks,
  about 22,000 energy).
- The controller's timer is 200,000 ticks at level 8 and is kept up by
  the guard duty of the other workers.

## Where

`UpgradePlan.crew` (capped branch), test in
`test/upgrade/UpgradePlan.test.ts`.
