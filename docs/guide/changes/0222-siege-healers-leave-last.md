# 0222 Siege: healers leave last

## Why

In the four practice runs of change 0221, five of eleven deaths were
the last creep on the way out. A squad that pulls back walks to where
it came in. The healers got there first, and each creep that arrived
walked home. Whoever was last, a wrecker, the fighter or once a healer,
came out alone under the towers with nobody in reach to mend it.

## What changes

- **Healers go last.** Leaving, a healer does not step toward the way
  out while a creep that cannot heal is further from it and not right
  behind it. The last of the squad, nearest the towers, is then a
  healer, which mends itself in full.
- **Healers wait at the way out.** A healer that has reached the way
  out stays and heals until every creep that cannot heal is there too.
  A creep right behind such a healer counts as there: behind a one-tile
  gap by the border the healers fill every tile in reach of the way
  out.

## Test

`test/siege/process.test.ts`, "pulls back from deep inside the practice
room without losing the last creep to leave": a boosted squad at the
first tower is called back under towers that aim at the least healed
creep. Before, the fighter came out last at 36% of its hits; now the
weakest creep on the way out is at 56%. Nobody dies in either case in
that world, which has no defenders; the practice matches have them.

## What it does not do

- A wrecker can still get a few tiles ahead of the healers on the way
  out and is struck there (the 56%).
- Once the last creep is right behind the healers at the gap, all walk
  home, and it is the last through the gap for two or three ticks.

## Setting

`SIEGE_COVER_WAY_OUT` true.

No siege runs on the live bot; nothing changes there until a room is
named with `besiege`.
