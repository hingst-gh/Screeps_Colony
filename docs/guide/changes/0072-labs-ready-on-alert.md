# 0072: Labs loaded for defenders while on alert

## What changed

A defender could already be boosted in the labs during an attack, but
the labs were only stocked once the defender asked. The keeper then had
to empty a lab and carry the compound and energy over, and a defender
that was not served within 80 ticks went without.

Now, while a room is on alert, the Labs process keeps its strongest
fighting compounds loaded ahead of time (`colony.standby`):

- On alert means the room's threat level is 1 or more, or we are at war
  with a player.
- Close combat first, then ranged, healing and armour: for each, the
  strongest compound the room holds at least 600 of. At most two labs.
- One output lab is always left to make compounds, and the two feeder
  labs are never used. With fewer than two output labs nothing is kept.
- When the alert ends the keeper carries the compounds back to storage
  and the labs go back to making compounds.

## Why

In the siege of W24S27 the fight at the wall was decided in the first
ticks after a wave arrived. A boost that arrives 80 ticks later is worth
little. The cost in peace is nothing, since nothing is kept loaded then.

## Settings (src/config/Tuning.ts)

- `LAB_STANDBY_AMOUNT` 600
- `LAB_STANDBY_LABS` 2

## Not seen live yet

Needs level 6 and compounds. Checked by tests of the choice of compounds
and of which labs are used.
