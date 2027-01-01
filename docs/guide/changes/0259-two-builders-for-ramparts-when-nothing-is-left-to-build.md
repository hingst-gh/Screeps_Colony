# 0259: Two builders raise the ramparts when nothing is left to build

From the live check at tick 75913850.

Seen in W26S21: its labs are done and no construction site is open.
The rampart line rose 178, then 50 hits a tick where 87 are needed to
reach its goal before the area's walls come down on January 11. The
room had one builder, none at all for 400 ticks, and 59,419 energy
stored against a reserve of 40,500.

Cause: a room with no sites is given one builder, whatever is stored.
Change 0243 gave a room its usual two while late buildings were open
and storage was over the reserve; once the last building was done the
count fell back to one.

Changed in `BuildProcess`: with no sites, ramparts under their goal
and storage at or over the reserve kept for now, the usual two
builders are wanted. Under the reserve it stays one. The limit by
stock (one builder, and one more for every part of the stock) still
applies, and so does the rule that takes surplus builders apart only
when storage is nearly empty.

This raises the existing lines faster. It changes no rampart's place
or goal.

Test: `test/colony/Level6.test.ts`, "with nothing left to build and
ramparts under their goal: one builder under the reserve, the usual
two over it" (fails without the rule: 1 instead of 2).
