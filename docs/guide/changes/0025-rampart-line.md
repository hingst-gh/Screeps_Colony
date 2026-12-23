# Change 25: a rampart line around the base

## Why

Only the spawn, towers and storage had ramparts. Anything else could be
walked up to and destroyed. The walls of the respawn area come down on
2027-01-11, after which other players can reach the room. A line needs
weeks of building to become strong, so it starts now.

## What changed

- `src/defense/WallPlan.ts` finds the shortest line of tiles that cuts
  every walkable way from the room's exits to the base (a minimum cut).
  Natural walls are used wherever they help.
- A Walls process per colony plans the line once storage stands and the
  controller is level 4, plans it again when the level changes, and
  places up to 4 rampart sites at a time.
- The line is drawn 3 tiles out from the base, and from the ground the
  next extensions and towers will be placed on, so it does not have to
  move as the base grows.
- Builders now raise the weakest rampart first instead of the nearest.

## Choices that are mine

- Ramparts only, no constructed walls: your creeps walk through
  ramparts, so no gates are needed and paths do not change.
- A margin of 3 tiles, the reach of ranged attacks.
- Sources and the controller are left outside when they are away from
  the base. Shutting them in would make the line much longer.
- A line of more than 150 tiles is not built.

## Limits

- Not seen live yet. Tested on made-up terrain and in the simulator.
- Defenders do not yet stand on the line to fight from it, and towers do
  not yet prefer enemies at the line.
- The line assumes the base keeps growing as a checkerboard around the
  first spawn. Labs and other late structures will be planned inside it.
- An old line's ramparts are kept up even after the line moves.
