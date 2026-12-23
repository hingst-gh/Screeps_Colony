# Change 20: reserving the rooms the colony harvests in

## Why

A source in an unreserved room holds 1,500 energy each refill; reserved
by you it holds 3,000. At level 4 the spawn can make a creep with two
CLAIM parts (1,300 energy), which is the smallest that keeps a
reservation growing. Remote sources are over half the colony's income,
so this is the largest single gain available now.

## What it does

- **Decision.** For each room with a worked remote source, the Outposts
  process compares the extra energy reserved sources would bring home
  with the extra cost: the reserver, the bigger miner and more haulers.
  The room is reserved when the extra energy is at least 1.5 times the
  extra cost. This is the owner's 1.5 rule for remote sources, applied
  to the difference reserving makes.
- **Reserver.** CLAIM and MOVE in pairs, two pairs at most for now. It
  lives 600 ticks and adds two ticks of reservation for every tick at
  the controller.
- **Timing.** A new process, Reserve, orders a reserver only when the
  reservation would be down to 300 ticks by the time one arrives. With
  two CLAIM parts that is roughly one reserver every 1,100 ticks.
- **Bigger miner.** A reserved source needs 5 WORK to dig out; the miner
  gets 6 (the owner's limit, and the overshoot rule).
- **Safety.** No reserver is ordered, and one on the way comes home,
  while armed enemies are in that room or the home room is attacked.

## Where to change it

- `RESERVER_CLAIMS_MAX`, `RESERVE_RENEW_BELOW` and `REMOTE_MIN_RETURN`
  in `src/config/Tuning.ts`.
- The arithmetic: `src/outposts/ReservePlan.ts`.
- Ordering and directing: `src/processes/colony/ReserveProcess.ts`.

## Limits

- A small miner already at a source stays until it dies, so the full
  gain shows only after up to 1,500 ticks.
- The spawn planner counts a reserver as if it lived 1,500 ticks.
- If an Invader core reserves the room, the colony stops working it, as
  before. Nothing attacks a core yet.
- Simulated over 6,000 ticks (reserved, sources at 3,000, one reserver
  at a time). Not yet seen on the live server.
