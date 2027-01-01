# 0261: The road hauler of a remote source is replaced in time

From the live check at tick 75916400.

Seen: W28S23's container full at 2,000 with 780 on the ground, and
W27S22's full with 463 on the ground, while the spawn serving W28S23
was only 53% busy. W29S22's remote income fell from 19.2 to 16.3 a
tick.

Traced in the room's history: the source's one hauler took its last
load at tick 75915246 with 215 ticks of life left, too few for another
round. Its successor was started at 75915476, after the old one had
died, and loaded first at 75915646. Four hundred ticks with nobody
carrying.

Cause: the first hauler of a dug source with no hauler left that
still counts is ranked 51, ahead of builders and reservers (change
0236). That rule sat on the plain hauler's wish only. A paved source's
crew is often one road hauler (the one with a WORK part that mends the
road), and its wish kept the usual rank of 45, so the successor stood
behind builders, reservers and other crews.

Changed in `OutpostsProcess`: the road hauler's wish gets the same
rank, and the check "no hauler left that still counts" uses each
hauler's own lead.

Test: `test/colony/Outposts.test.ts`, "gets its first hauler before
builders and reservers, and later ones at the usual rank" now also
asks the road hauler's wish for the same rank.

Looked at and left: W26S23's housekeeper hauler stands 64% of its
time and is as large as the others (2,250 energy, a tenth of that
spawn's time). A smaller body for it needs a wish of its own; not
done here.
