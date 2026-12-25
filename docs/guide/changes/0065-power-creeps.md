# Change 65: power creeps (operators)

Built ahead. Asked for by Drenin on 2026-12-24 as part of building out
every game feature. Nothing here acts until you have typed a command.

## What was missing

The bot could now get and process power (change 62), and had no use for
the account power levels that brings.

## What changed

- **Which powers, in which order** (`src/power/OperatorPlan.ts`). A fixed
  order of an operator's 25 levels for an economy and defence empire:
  ops first, then filling extensions, towers, spawn speed and FORTIFY by
  level 7, source regeneration from level 10. None of the powers that
  attack another player are taken. The order is checked against the
  game's own level rules in the tests.
- **You spend the levels, not the bot** (`src/power/PowerConsole.ts`).
  `power()` shows the account power level, each operator, and the next
  step with the exact command. `powerDo("create Operator1")` and
  `powerDo("upgrade Operator1 GENERATE_OPS")` are the only places where
  a level is spent. You may type a different power than the one
  suggested; the game's rules are checked first and the reply says what
  the bot would have chosen.
- **You open the room** with `powerRoom("ROOM")`. The first operator in a
  room switches power on at the controller, which cannot be undone and
  lets other players' power creeps use powers there too.
- **The operator at work** (`Operators`,
  `src/processes/empire/OperatorProcess.ts`). Spawned at its home
  room's power spawn, renewed there before it runs out, then one power
  a tick: ops whenever ready; under attack FORTIFY, towers, spawn and
  extensions; in peace source regeneration, extensions when spawn
  energy is low, the spawn when creeps queue, storage when full, labs,
  and the power spawn when ops are plentiful. In peace 100 ops are kept
  back for the next attack.

## Why this way

- Creating a power creep or choosing a power can only be taken back by
  deleting the creep, which takes 24 hours. That is a decision about
  your account, so it stays with you.
- Ops are the limit: level 1 of GENERATE_OPS makes 20 ops in 1,000
  ticks, and one use of OPERATE_SPAWN costs 100. So ops are raised
  early, the cheap powers come first, and the costly ones are used in
  peace only when there is a clear need.
- One operator is raised to level 8 before a second is suggested: a
  level 1 operator makes too few ops to help a room.

## Tested

`test/power/Operators.test.ts`: the order is legal and complete; the
advice never spends a level that is not there; no level is spent without
the typed command; an operator stays out of the world until its room is
opened, then spawns, switches power on, makes ops, fills extensions,
renews its life, and strengthens towers under attack.

## Not yet covered

- OPERATE_FACTORY (a factory level for higher goods) and
  OPERATE_TERMINAL: to be agreed with the factory and market work.
- OPERATE_OBSERVER and OPERATE_CONTROLLER (creep level 20).
- Buying ops on the market when they run short.
- An operator fleeing or sheltering when hurt.
