# Change 37: a declared enemy, and new rooms kept away from them

## Why

Drenin asked Casualkilla420 for a truce on 2026-12-24. The answer was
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
