# 0053 Siege: raiding a named player's outposts

**What changed.** The siege goal "outposts" now does something. You name a
player by their room, `besiege("ROOM", "outposts")`, and a pair of raiders
goes through the rooms around it and attacks that player's creeps there. The
room itself, with its towers, is never entered. Nothing happens until you
name a room.

**Why.** Outposts have no towers, so this needs no boosts and no high room
level: a raider costs from 500 energy. An outpost that is not worked brings the
defender nothing, and a reserver that dies halves the sources there. It also
answers the open question of the border bounce: whether outposts feed the room.

**Who is hit.** Only creeps of the named player. These rules are in the code,
not left to judgement:

- Another player's creep is never a target, league member or stranger.
- One target at a time. The area attack is never used.
- Two raiders at most (`SIEGE_RAID_CREEPS`). That is the starting value for
  "not a large force" in rooms others may work.
- Rooms that are anybody's home, ours, or reserved by us are left out.
- If a creep that is not the named player's hits the raiders, they leave that
  room for 5,000 ticks and you are told. They do not hit back.

**How it runs.**

1. The rooms within two of the named room are listed, without crossroads
   lanes and sector centres.
2. The pair visits them in turn. In each: what can hurt them first, then the
   reserver, miners, haulers.
3. Guards with at least 0.8 of the pair's strength: the raiders leave that room
   for 300 ticks and go to the next. The guards' cost is counted as the
   defender's spending.
4. It ends when no room has anything left, or when after three raiders' worth
   of spending the defender has lost less than 1.5 times that. You get one
   notification with both totals.

**How it was checked.** In the simulator: the pair kills the named player's
miner and hauler (750 energy counted) while a league member's miner and a
stranger's hauler beside them are never shot; with a strong guard present not a
shot is fired and the guard's 1,300 is counted; when a stranger's guard strikes
them they leave and shoot nobody.

**Not built yet.** Breaking containers, wearing down a reservation, dodging a
guard instead of leaving, and running raids by themselves ahead of a "threat"
siege. All numbers are starting values, not tested live.
