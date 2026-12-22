# Change note 5: more pioneers when energy piles up

## What this adds

Seen on the live server: the miner dug faster than three small pioneers
could spend, so energy piled up beside the source while the spawn sat full
with nothing to make.

In stage 1 the bot now orders one extra pioneer for every 250 energy lying
unused in the room (on the ground, in tombstones, in source containers), up
to the usual limit of 8. When the pile is gone the wish drops back and the
extra pioneers simply live out their lives.

It is a rule about a room's condition, spare energy, and applies to any
room in stage 1.

## Why it is built this way

- Pioneers were counted only from free digging tiles. That is right when
  pioneers dig, and too few when a miner digs and pioneers only carry and
  build.
- The parked haulers are not used for this. Having them carry energy to the
  building sites would also help, but it needs haulers to hand energy to
  working creeps, which belongs with the hauling contracts in a later change.

## How it was checked

110 tests pass, including one that drops 600 energy in a stage 1 room and
sees two extra pioneers wished for, then none once it is spent.

## Things you may want changed later

- `PIONEER_PER_SPARE_ENERGY` (250) and `PIONEERS_MAX` (8) in
  `src/config/Tuning.ts`.
