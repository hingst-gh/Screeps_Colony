# Change NN: upgraders hand their boost back

Built ahead on 2026-12-24. Needs labs and a boosted upgrader (change
68), so level 6 at the earliest.

## What changed

- A boosted upgrader whose life left just covers the walk to the labs
  (two ticks a tile plus 40) goes there and has the boost taken off.
  The game returns half the compound, 15 per WORK part, as a pile
  under the creep. It then goes back to upgrading for what life it
  has left. Not while enemies are in the room.
- The keeper picks up a pile of 30 or more of anything but energy
  lying by the labs and puts it in storage. This also collects what
  siege creeps leave there when they hand boosts back (the limit named
  in change 51).

## Why

A 15 WORK upgrader takes 450 of a compound. Half back means the same
labs keep two boosted upgraders going where they kept one and a half.

## Limits

- Only a keeper that is already alive collects; no keeper is made for
  a pile alone, and a pile loses one unit a tick.
- The lab used is busy for a while after (the game's rule), which
  delays one reaction.
- The simulator has no boosted body parts: the rule is tested as a
  plan, the walk is not.

## Where

`UpgradeBoost.giveBack`, `UpgradeProcess.giveBack`, pile pickup in
`TradeProcess.run`, `Tuning.UPGRADE_UNBOOST_MARGIN`,
`Tuning.KEEPER_PILE_MIN`.
