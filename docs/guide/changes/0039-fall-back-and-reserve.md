# Change 39: fall back to the core, and a defence reserve

Two lessons from the siege of 2026-12-24 that Drenin picked.

## Fall back to the core

On the line a few fighters faced an armed force many times their
strength and could kill nothing there. Now, when the armed enemies in
the room deal at least twice what our fighters deal (`FALLBACK_RATIO`)
and no enemy can be killed this tick, the fighters give up the line
and gather within 2 tiles of the tower (the spawn when there is no
tower). There the tower hits hardest and all fire lands on one target.
They return to the line when that has not been true for 25 ticks
(`FALLBACK_HOLD`), so they do not run to and fro. Against wreckers and
healers without weapons nothing changes: those cannot hurt a fighter,
so gaps are still held.

Not included: plugs keep their gap, and workers keep their own rule
(they flee armed creeps).

## Defence reserve

The old home's storage went from about 30,000 to 0 in an hour of
mending. One rule now holds in peace and war: part of the storage is
not for ordinary work. Its size grows with the room
(`DEFENCE_RESERVE`: 10,000 at level 4, 20,000 at 5, 40,000 at 6,
60,000 from 7).

- Extra upgrading starts only above the reserve.
- Builders and other workers stop drawing from storage at half the
  reserve in peace, and at a quarter of it (never under 2,000) while
  an enemy force is about, when mending the wall is part of the
  defence. They still use source containers and loose energy.
- The tower and the spawn are filled by haulers whatever the level, so
  what is under the line goes to tower fire and defenders.

Rooms without storage (levels 1 to 3) have no reserve, so early growth
is not slowed.
