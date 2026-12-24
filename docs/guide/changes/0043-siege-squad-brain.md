# Change 43: a siege squad that thinks as one, played in the battle model

## Why

Second stage of the siege plan (`docs/guide/siege-plan.md`, sections 5
to 7). The force that besieged us on 2026-12-24 was big enough but
arrived in pieces and never reacted. This change is the part that makes
a squad act as one group and react, and it is proven by playing whole
sieges in the battle model. **It steers no real creeps yet**: nothing
calls it outside tests.

## What changed

- `src/siege/SquadBrain.ts`: one function that gives every creep of a
  squad its orders for a tick, from the fight as plain data.
  - **Goes in as a block.** Wreckers never get further ahead of their
    tiles than the healers are from theirs.
  - **Tight formation.** Wreckers at the wall, healers on the tiles
    behind that touch most front tiles, ranged fighters on the free
    tile that touches most healers. Nobody stands apart.
  - **Heals the creep that will be hit.** It works out which creep a
    defender who counts would choose, and heals it before the hit
    lands; what is left goes to whoever is hurt.
  - **Healers keep their place.** A hurt creep that walks off is not
    followed.
  - **Ranged fighters shoot whatever stands in the open in reach**,
    weakest first, and step up to a blocker near our wall. Otherwise
    they help break the wall.
  - **A front creep under half health steps back**, is healed, and
    returns above 90%.
  - **Changes the way in.** Every 25 ticks it compares the ticks left
    here, from how fast the wall really falls, with the ticks at the
    other way in. It changes when the other is under 70% of that, or
    when this wall has not weakened for 50 ticks.
  - **Stop rule.** It withdraws when healing in reach has been below
    the damage taken for 3 ticks while the defender is really hitting,
    when too few healers are left, when no wrecker is left, or when the
    wall cannot be broken and there is no other way in. It keeps a short
    log of each decision with its reason.
- `src/siege/SiegeSim.ts`: builds battle-model creeps from siege bodies
  (boosts included), a defender that does not spare tower energy, and
  plays squad against defender to the breach or the withdrawal.
- `src/siege/EntryScore.ts`: each way in now also lists the tiles for
  wreckers and for support.

## What the played sieges showed

Seven fights are in `test/siege/squad.test.ts`. Findings:

1. A level 7 squad without boosts (3 wreckers, 4 healers, 1 ranged)
   breaks a 300,000 wall under one tower in under 150 ticks with no
   loss.
2. Under four towers at close range the same kind of squad leaves after
   3 ticks with every creep alive. That is the stop rule doing its job.
3. Six towers at close range: the level 8 squad without boosts leaves;
   with top boosts the same seven creeps break a 5 million wall and lose
   nobody.
4. **A boosted creep that takes one unhealed hit is in trouble.** The
   hit strips its TOUGH parts, and from the next tick it takes the full
   damage, more than three times as much. Healing after the hit is too
   late. This is why the squad heals the creep it expects to be hit, and
   why the first version, which healed the creep hit last, withdrew
   where this one wins.
5. **The defender fires at whoever stands apart.** A ranged fighter two
   tiles from the healers died first in an early run. Hence the tight
   formation.
6. When the towers repair the wall as fast as it breaks, the squad
   changes to the second way in and breaks through there.
7. A defender who keeps all fire on one healer changes nothing: the
   squad holds or leaves, and loses nobody.

## Where it could be improved

- Creeps in the model cannot swap tiles, so a hurt front creep steps
  back and leaves its tile empty until it returns.
- Going inside after the breach, the two tile gap, and targets inside
  are the next stage.
- The model has no mass attack and no hitting back (asked of the battle
  model's owner).
