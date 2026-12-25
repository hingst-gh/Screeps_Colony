# Change 74: the hunter clears Invader groups in its keeper room

Part of the Source Keeper room work Drenin asked for on 2026-12-24.

## What was missing

When Invader creeps appeared in a keeper room, the miners, the haulers
and the hunter all went home and waited. Invader creeps live 1,500
ticks, so each raid cost a keeper room up to a whole crew's life of
income, while a creep with 10 RANGED_ATTACK and 5 HEAL parts stood idle
at home. Guards are not sent to keeper rooms, because they would run at
the keepers.

## What the game sends (read from the game server's own code)

A raid needs about 100,000 energy dug in the room and an Invader
stronghold somewhere in the sector. In a keeper room it is always two
to five creeps of the small kind: shooters with 3 RANGED_ATTACK (30
damage a tick) and healers with 5 HEAL (60 a tick), 1,000 hits each.
Each one is boosted with a chance of one half, and a boosted part does
four times as much.

## What changed

- `KeeperPlan.repels` decides whether one hunter can clear a group: it
  has to out-shoot their healing, and what they do to it beyond its own
  healing has to leave it its margin of 1,000 hits when the last one
  falls. Boosted parts count at their worth.
- The hunter decides once per group, on what it sees. If it can win it
  stays: healers first, then the nearest; it shoots from 3 tiles, heals
  itself in the same tick, backs away from any Invader that strikes and
  stays out of the keepers' reach. If it gets close to dying after all,
  it leaves. If it cannot win, it goes home with the crews as before.
- The room is marked safe the tick the hunter sees it empty of
  Invaders, so the crews turn round at once. A raid takes the room off
  the list of worked rooms for a moment; the hunter now waits up to 100
  ticks in the room for it to come back, where it used to walk home.

## What it does not do

A group with a boosted healer (240 healed a tick against the hunter's
100 damage) or two boosted shooters is left alone, and the room earns
nothing until they die of age. A second fighter for such groups is not
built. The share of time lost to raids in the return forecast
(`KEEPER_RAID_UPTIME`, 0.8) is unchanged: it is still a guess, to be
measured live.

## Checked with

- `test/keepers/KeeperPlan.test.ts`: which groups are taken on.
- `test/colony/KeeperRoom.test.ts`: after 6,000 ticks of keeper room
  work a shooter and a healer walk in and the hunter kills both; then
  two boosted shooters and a boosted healer walk in and the hunter
  leaves alive.
