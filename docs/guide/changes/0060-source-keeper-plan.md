# Change 60: the plan for Source Keeper rooms

Asked for by Drenin on 2026-12-24 as part of building ahead; harvesting
keeper rooms was one of the first goals for this bot.

## What was missing

The bot refuses every room with keeper lairs. It had no way to say
what creep beats a keeper, what a keeper room would bring, or when a
miner has to step back.

## What changed

A new file, `src/keepers/KeeperPlan.ts`, holds the arithmetic. It
changes nothing the bot does: no process calls it yet.

- **The fight, by the engine's rules.** Read from the game's own code:
  the keeper's body and how it loses its weapons, its strike and its
  shot each tick, and the answer blow a creep gives when struck hand to
  hand. `KeeperPlan.duel` plays one hunter against one keeper tick by
  tick and says who wins, how long it takes, how low the hunter drops
  and how long it mends.
- **The hunter's body.** `KeeperPlan.hunter(energy, lairs)` tries every
  mix of ATTACK, RANGED_ATTACK and HEAL the spawn could pay for and
  keeps the cheapest that wins with 1,000 hits to spare and is ready
  for the next lair in time. Below 2,900 energy nothing wins; with the
  time limit it starts at level 7. Body kind `hunter_N` (N lairs).
- **The miner.** Body kind `lairMiner_T`: WORK for 4,000 energy in the
  300 ticks less the T it stands clear, one CARRY, half as many MOVE.
- **Timing.** `KeeperPlan.clear` (when a worker leaves and stays away),
  `KeeperPlan.next` (which lair the hunter goes to), `KeeperPlan.fit`
  (whether a hurt hunter may take the next fight).
- **Return.** `KeeperPlan.room` puts the room's sources and the hunter
  into the same return every remote source is judged by, less a fifth
  for Invader raids.

## Why this way

- One hunter that wins alone, rather than a pair, keeps the first
  version simple. A pair of small creeps could do it at level 6; that
  is left for later.
- The cheapest winning body, not the biggest: the hunter is pure cost,
  and a bigger one brings no more energy home.
- The raid share is a guess. It gets measured when a keeper room is
  first worked.

## What to look for

Nothing live. `npm test` runs `test/keepers/KeeperPlan.test.ts`.
