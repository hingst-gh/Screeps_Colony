# Change 45: a way through for the league, and taking an agreed room once it is free

Built ahead. None of it has run live yet; see "Built ahead, not yet
seen live" in `how-it-works.md`.

## The rampart line leaves the road open where it can

Our own creeps walk over our ramparts; nobody else's can. The league's
terms ask us not to block them when they travel through our rooms.

When the rampart line is planned, the bot now checks which sides of the
room can still be walked between with the line standing
(`WallPlan.shuts`). Sides the rock already keeps apart do not count.

- If the line shuts a way and we have a league, the line is drawn
  again 2 tiles and then 1 tile out from the base instead of 3
  (`WALL_MARGIN_LEAST`), and the tightest change that opens more ways
  is kept. Less margin means an enemy outside can reach the outermost
  buildings with ranged attacks, which is the price of the open road.
- If the way stays shut, the full line is kept and
  `explain("Walls ROOM")` says which sides are cut off, so the owner
  can tell the league to go round.

Not done, on purpose: opening ramparts to everyone (`setPublic`). A
public rampart lets any player through, an enemy included, and the
owner's stance is "trust, but be prepared".

For W29S22 the planned line is 23 tiles on the west side of the room
and shuts nothing: top, right and bottom stay joined.

## An agreed room that someone else still owns

A room on the agreed list that a player outside the league owns is
ours to claim once they are gone.

- Scouts look at it every 6,000 ticks (`SCOUT_PROMISED_ROOM_FACTOR`),
  not every 30,000 like any other owned room, so the bot notices
  within hours when it falls empty. A scout costs 50 energy; nothing
  else of ours goes there while it is owned.
- Once nobody owns it, a player outside the league who worked there
  blocks the claim for 1,500 ticks only (`EXPAND_AGREED_OTHERS_MEMORY`,
  one creep's life), not 25,000. Outside agreed rooms the 25,000 stand.
- A league partner's workers still keep us out, in agreed rooms too:
  the owner's word is to work around them. When that is the only thing
  between us and a claim, the room is written to `Memory.wanted` with
  the reason, so the owner can ask the partner for it.

The bot takes no part in the league's attack on such a room. It has no
rule that sends fighters to a room it does not own.
