# 0045 The siege with real creeps (unboosted)

**What changed.** Until now the siege code only reported and simulated. Now a
room named with `besiege("ROOM")` is really besieged, by a new process called
Siege. It does not exist until a room is on the siege list, and it stops and
disappears when the list is empty.

For each named room it goes through these steps:

1. **Scout.** One 50-energy creep walks there for a look.
2. **Decide.** From what the scout saw it sizes the squad (change 0041), checks
   that the spawns can make it before its first creep is too old, and plays the
   assault ahead (change 0043). If any of this fails, nothing is sent: you get a
   notification with the reason, and it looks again 1,500 ticks later, or when
   the room's safe mode ends.
3. **Gather.** Wreckers, healers and a ranged fighter are made at the home
   room, one spare healer included.
4. **March.** The squad walks to the room before the target and meets there.
5. **Fight.** It goes in together, steered by the squad's mind from change
   0043: break the weakest way in, heal the creep the defender is hitting,
   switch to the other way when that is quicker, withdraw when healing falls
   behind. Towers and spawns that can be reached are broken first.
6. **Leave.** When the room's towers and spawns are gone, when the squad
   withdraws, or when you call it off with `unsiege("ROOM")`, the creeps walk
   home and are taken apart at the spawn, which gives back part of their cost.

**The economy comes first.** This is your rule that a siege must not get in
the way of normal room work.

- Siege creeps are wished for below every other wish, so the spawn makes them
  only when nothing else is wanted.
- They are made only while the home room's storage holds its defence reserve
  plus 20,000 energy. Below that, the siege waits and says so.
- A room without storage cannot feed a siege at all.
- If the home room comes under attack, the squad is called home.
- One siege may cost at most three squads. After that it stops.

**What it never does.** It never starts by itself. It never besieges an ally
or league member: a name is refused if the owner is known, and dropped the
moment the scout sees that the room belongs to one. Allied creeps in the
target room are never fired on.

**Relief.** A creep too old for the walk home plus a little goes home to be
taken apart. Its replacement is made early enough to overlap. A replacement
walks in alone only when the towers' fire on the way would leave it more than
half its hits; otherwise it waits for a healer and a second creep.

**Found while testing, and fixed.**

- The squad withdrew on the walk in although its healers could cover the
  damage, because it judged the creep it guessed would be hit, not the one that
  was. It now judges the creep really hit, and heals a creep the defender has
  hit twice running before any guess.
- A squad that withdrew stopped healing while it left. It now leaves as a
  group and keeps healing until it is back where it came in.
- A squad of nine large creeps cannot be made by one spawn before the first
  is old. The decision now counts spawn time and says so.

**What it cannot do yet.**

- Drain towers from the room's edge. Without boosts, bodies from a room below
  level 7 cannot stand next to a tower, so against a room with working towers
  a level 4 to 6 home room will answer "not possible" for now.
- The goals "outposts" and the controller part of "claim".
- Boosts, nukes and power creeps (stages 4 and 5).

**Seen live?** No. It has run only in tests: a room with a spawn under a
rampart, the same with a tower, a fight long enough to need a replacement,
storage below the reserve, a league member's room, and calling it off.

**Numbers you can change** (in `src/config/Tuning.ts`, all starting values):
`SIEGE_SPARE_ENERGY` 20,000, `SIEGE_BUDGET_SQUADS` 3, `SIEGE_MAX_ROOMS` 6,
`SIEGE_RETRY_TICKS` 1,500, `SIEGE_GATHER_TICKS` 1,500, `SIEGE_MIN_LIFE` 600,
`SIEGE_OVERLAP_TICKS` 150, `SIEGE_GATHER_SLACK` 1.25, `SIEGE_GATHER_SPARE` 300.
