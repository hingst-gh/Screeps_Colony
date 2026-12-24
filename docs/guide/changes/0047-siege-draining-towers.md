# 0047 Siege: draining towers, then breaking in

**What changed.** When a named room cannot be attacked straight away because
its towers hurt too much, the Siege process now checks whether the towers can
be emptied first. If they can, it sends healers only. They stand in a block of
four at the room's edge, where each tower does its least (150 a tick), heal
each other, and let the towers fire. Every shot costs the defender 10 energy.

When every tower is empty, it works out the squad for an assault on silent
towers, makes the wreckers, and brings them in while the healers stay and keep
the towers empty. From there the siege runs as in change 0045.

**When draining is worth it.** It is worked out before a creep is made:

- The towers must spend more than the room earns. A room earns at most 10
  energy a tick for each source; a tower spends 10 a tick. So one tower in a
  room with two sources can never be drained, three towers can.
- What is stored must run out within three waves of healers. A room with a
  few thousand energy qualifies; one with a full storage does not.
- Four healers that all stand next to each other must cover the damage at the
  edge with the usual margin.

`siegeplan("ROOM")` now shows this as a line "Draining the towers first", with
the reason when it is not possible.

**Reacting.** If the towers have energy but do not fire for 100 ticks, the
defender is not taking the bait: the healers come home and you are told. If
healing falls behind, they withdraw as any squad does. If the towers are
refilled once the wreckers are in, the squad's stop rule decides.

**Also fixed.** A squad now remembers the tile where it came into the room as
its way out. Before, a squad that broke a second building could take a tile in
the middle of the room for its way out and walk back and forth there.

**Why.** Your plan asked for "drain, then break". Without boosts this is the
only way a room below level 8 gets past three or more towers.

**Seen live?** No. In tests: three towers emptied from the edge by healers of a
level 7 room with none lost, then the towers and the spawn broken; and a
defender who holds fire.

**Numbers you can change** (`src/config/Tuning.ts`): `SIEGE_DRAIN_WAVES` 3,
`SIEGE_DRAIN_QUIET_TICKS` 100.
