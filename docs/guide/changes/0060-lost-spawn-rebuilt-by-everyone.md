# Change 60: a room that loses its spawn rebuilds it with every hand

Found by the bug hunt in the simulator, not live: a level 3 room with
two miners, six haulers, four upgraders and two builders had its only
spawn removed. A new spawn site was placed, but only the two builders
worked on it. They happened to be old and died after 3,400 of the
15,000 energy. The upgraders went on upgrading, the haulers went on
feeding them, and 1,400 ticks later the last creep died of age beside
a spawn site nobody could finish. Nothing told the owner.

For an account with one room that is the end of the colony, and no
creep can be replaced while the spawn is down, so it has to be built
by the creeps that happen to be alive.

## What changes

While a room has no spawn and a spawn site exists:

- `Upgrade` sends every upgrader, standard and excess, to build the
  spawn. The controller is only kept from losing a level.
- `Hauling` gives the upgraders' container nothing, and hands energy
  directly to any working creep standing within 3 tiles of the site.
  An upgrader has one CARRY and one MOVE; walking to a container for
  every 50 energy made the whole crew build about 12 a tick. Fed where
  they stand they build as fast as the sources dig.
- `Spawn` emails the owner once when a room that had a spawn has none.
  A newly claimed room, which has not had one yet, sends nothing.

## Result in the simulator

The same room, same creeps: the spawn stands again 790 ticks after it
was lost, and 500 or less of the energy went into the controller
meanwhile.

## Test

`test/colony/SpawnLost.test.ts`. It fails on the old code.
