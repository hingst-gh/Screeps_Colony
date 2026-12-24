# Change 37: a declared enemy, and new rooms kept away from them

## Why

Drenin asked the attacking player for a truce on 2026-12-24. The answer was
that they mean to wipe the sector before the Respawn Area opens on
2027-01-11. The war footing faded 50,000 ticks after the last attack,
which a quiet spell between waves could outlast.

## What changed

- `sworn("Name")` in the console marks a player as a declared enemy.
  War with them no longer fades: walls stay at the war goal, the stock
  is kept, lookouts watch their approach rooms. `unsworn("Name")` or
  `forgive("Name")` ends it. The bot never sets this mark by itself; it
  is the owner's word about what a player said.
- New rooms are scored by distance from enemy homes. For every room a
  candidate is nearer than 5 rooms (`EXPAND_ENEMY_REACH`) to a room
  owned by a player at war with us, it loses 8 points
  (`EXPAND_SCORE_ENEMY_ROOM`); a source is worth 20. Enemy homes are
  the rooms scouts have seen them own.

## Not changed

Other players are judged by their own acts only. Fighting our enemy, or
walking through, never counts against them.

## Still to do

A room that lost its spawn being rebuilt by any other room of ours;
keeping one safe mode for a real breach.

## Follow-up: any room rebuilds a room that lost its spawn

Settlers used to come only from a colony at level 4 with 1,300 spawn
capacity. If the home room lost its spawn, the young refuge could not
send anyone back. Now a room with no spawn at all is helped by the
nearest room of ours that has one, whatever its size, when no full
parent is in reach. The usual hold still applies: nobody is sent into
a room under attack until it has been quiet for 500 ticks.
