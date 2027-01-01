# 0258: Links do not feed the controller past an empty storage

From the live check at tick 75911300 (season server, room E3S22).

Seen: storage fell from 1,877 to 0 and stayed there. Containers near
0, 109 energy in the spawn and extensions, both builders empty. The
room took in 14.5 energy a tick after creep costs, and the controller
took 13.6 of it through one 15 WORK upgrader. The reserve line said
2,500 was to be kept.

Cause: the rule that keeps a first reserve lives in hauling. While
storage is under the saving line, haulers do not fill the upgraders'
container or load the link beside storage. But a link at a source
sends straight to the controller's link, first, whenever that has
room. In a room with links at its sources the rule never held: what
the miners dug went to the controller before storage saw it.

Changed in `LinkProcess` (`LinkProcess.saving`): while storage is under
the saving line (`SiegePlan.savingLine` of the reserve kept for now)
nothing is sent to the controller's link, from a source or from the
link beside storage. The sources' links send to the link beside
storage. In `HaulingProcess`, that link's energy then counts in full
as something to carry into storage. Off while the controller is close
to losing its level, as in hauling.

Expected: E3S22's storage climbs to its saving line, the upgrader
stands idle part of the time until then, builders and the spawn are
fed again. After that the upgrader gets what comes in above the line.

Also: `explain("Labs ROOM")` and the guide no longer say that minerals
are never bought.

Test: `test/layout/Links.test.ts`, "gets nothing while storage is under
the saving line, unless the controller is close to losing its level".
The decision is tested; the sending itself has no simulator test.

Not changed, still open: E5S22 barely pays for its crew and reservers
in that room.
