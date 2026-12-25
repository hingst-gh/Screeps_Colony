# 0098 Siege: healers beside every front creep

## What changed

- When the siege code scores a way in, it now picks the healers' tiles
  beside all the front creeps, not only beside the one that stands worst.
  Tiles are taken in the order that keeps the least covered front creep
  covered. Before, the healers could all stand beside one wrecker, and a
  defender in the ramparts struck the wrecker two tiles from them, where
  healing is a third.
- More healer places are counted for a way in as a result, so the sizing
  may send more healers where they are needed.
- A squad that pulled back may be joined by up to six more creeps before
  it goes in again (`SIEGE_REGROUP_EXTRA`, before: four). The budget and
  the spare-energy rule still apply.

## Why

A stress run from a level 8 home showed a siege that went in against a
rampart fighter it had seen, was struck at the wall harder than it was
healed, pulled back twice and spent 66,200 energy for nothing. The play
beforehand had said yes because it assumed healing the squad could not
give from where the healers were sent.

## Checked

- In the simulator that room is now taken at the first try with no creep
  lost. The three stress tables from a 5,600-energy home: 24 of 48 rooms
  taken (before: 21), no creep lost in the tables that count losses.
- One test changed: the squad that used to need a second try against a
  fighter in the ramparts and a fed tower now wins at the first, so the
  test allows one or two tries.
- All 797 tests pass. Nothing here runs until a room is named with
  `besiege()`.
- Not seen in a real fight.
