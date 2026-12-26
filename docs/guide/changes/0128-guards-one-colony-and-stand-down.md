# 0128: One colony answers an Invader, and idle guards are taken apart

## Why
Four guards from two colonies stood in W28S23 with no task for the
rest of their lives: both colonies had answered the same Invader, and
nothing used the guards afterwards.

## What changed
- When two of our colonies see the same Invader or raider next door,
  the one that already has a guard for that room keeps the job; with
  none yet, the colony whose name sorts first. The other says so in
  explain("Guard ROOM").
- When a colony has had nothing to guard against for 300 ticks, its
  guards walk home and are taken apart at the spawn, which gives back
  part of their cost. A new threat before then keeps them.
