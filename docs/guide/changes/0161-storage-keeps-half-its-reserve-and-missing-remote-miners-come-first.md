# 0161: Storage keeps half its reserve; a missing remote miner comes first

## What was seen (live check at tick 75795050)

- W29S24's storage went from 12,200 to 0 in 765 ticks, with a reserve
  of about 5,400 kept. Two standing upgraders ordered while it was
  full went on taking 15 a tick, excess upgraders 3 to 6 more.
- Remote miners that died of age were replaced 124 and 316 ticks
  late (sources in W27S23 and W29S23): the spawn made a builder, an
  upgrader and two reservers first. The sources stood full and their
  haulers waited.

## Causes

- The reserve only limited how many upgraders were *ordered*. The
  surplus over it was spread over 500 ticks, so 6,800 over ordered a
  second 12 WORK upgrader, which then takes 18,000 in its life. And
  nothing stopped living upgraders drawing storage down to 500.
- A remote miner ranked 46, under builders (50) and reservers (49),
  whether or not its source had a crew waiting for it.

## What changed

- A further standing upgrader is ordered only for a surplus that
  feeds it for its whole life: `STORAGE_SPEND_TICKS` 500 to 1,500.
- While storage holds less than half the reserve kept for now
  (`RESERVE_HOLD_SHARE` 0.5), haulers fill storage before the
  upgraders' container. The controller's downgrade guard still
  overrides this.
- The miner of a remote source whose haulers are alive ranks 52
  (`SPAWN_PRIORITY_REMOTE_MINER_MISSING`).

## What to expect

Storage in a room with storage stays above half its reserve. Upgrading
may dip for a while where a room has more upgraders alive than its
income feeds; the points are not lost, the energy stays in storage and
orders upgraders later. Remote sources lose fewer ticks at a change of
miner.

## Checks and limits

Test for the ordering rule updated with the live numbers. The half
reserve hold and the miner's rank have no test of their own. Not seen
live.
