# 0068 Larger haulers from level 6, hauler numbers from the real path, and a link that never blocks the way in

## Larger haulers

A hauler was built with at most 8 sets of two CARRY and one MOVE (800
capacity). From a spawn capacity of 2,300 (controller level 6) it may
now have 16 sets (`HAULER_LARGE_FROM_CAPACITY`). One large hauler moves
what two small ones did for the same energy, with half the moves, and
moves are what cost CPU. The count is worked out from the capacity, so
fewer are ordered; a room that builds large haulers keeps at least two
(`HAULERS_MIN_LARGE`), so that the spawn never waits on a single creep.
Remote haulers use the same body and are counted the same way.

## Hauler numbers from the real path

The number of haulers came from the straight distance between each
source and the spawn or controller, times 1.3. Round a wall the real
walk can be twice the straight line. The walk is now measured along the
path (`findPathTo`), once per source and again every 5,000 ticks
(`HAUL_PATH_TICKS`). A source whose link takes what its miner digs is
left out of the sum.

## A source's link never stands on the way in

Found by the bug hunt's review of change 0063. The link went on the free
tile beside the miner's tile that is nearest storage, which is usually
the very tile the walk from storage arrives on. Where that tile is the
only way in, the link would have walled the miner and the haulers off.
The tiles of the walk from storage to the digging tile are now kept
free; if no other tile is free, the source gets no link.

## Not yet seen live

W29S22 is level 2. Large haulers come at level 6, links at level 5.
