# 0074: Towers shoot an enemy's power creep

## What changed

Defense only looked at ordinary creeps. An enemy's power creep could
stand in a room of ours, switch off a spawn, a tower or the terminal
from 20 tiles away and shield its own side, and no tower fired on it.

- A power creep of a player Conduct calls Hostile is now a tower target
  and is shot ahead of everything else, like a creep with CLAIM parts.
  The usual limits still hold (no shots that cannot pay under safe mode
  or at the room's edge).
- When any other player's power creep uses a power that shuts down one
  of our buildings (DISRUPT_SPAWN, DISRUPT_TOWER, DISRUPT_SOURCE,
  DISRUPT_TERMINAL), that is written down as a hostile act against a
  building, with the usual consequences. A league member is not dropped
  for a single act, as with a stray shot.
- A Neutral player's power creep that only passes through is not shot.

## Why

A power creep has 1,000 hits a level and cannot heal itself, so towers
kill it fast, and its owner waits 8 hours to bring it back. Found by
the power thread while reading the defense code.

## Not seen live yet

Checked by a test of the towers' choice only. The simulator has no
power creeps.
