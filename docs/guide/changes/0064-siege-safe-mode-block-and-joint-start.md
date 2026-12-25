# 0064 Siege: blocking safe mode, joint sieges by the clock, anybody's nuke

**What changed.** Three additions to the siege code. All of it stays off
until you name a room with `besiege`.

**1. The defender's safe mode is blocked.** Safe mode is what ends most
sieges: the defender starts it when the wall falls, and nothing can be
damaged for 20,000 ticks. The game refuses safe mode while the controller is
"upgrade blocked", which is what an attack on the controller with a CLAIM part
causes, for 1,000 ticks. Checked in the game's source. So:

- When the room is judged, the bot looks whether it has a safe mode in hand
  and whether a tile next to its controller can be walked to without breaking
  anything.
- If both, one creep (one CLAIM, up to five TOUGH, 650 to 950 energy) is made
  once the squad is complete, because CLAIM lives only 600 ticks. The squad
  waits next door up to 150 ticks for it.
- It goes in after the squad has formed up, walks to the controller and
  attacks it. You are told: "its safe mode is blocked for 1000 ticks".
- Another is made only when those ticks are about to run out.

A controller that is walled in cannot be blocked this way; `siegeplan` already
says which it is. Switch: `SIEGE_BLOCK_SAFE_MODE`.

**2. A joint siege starts at the agreed tick.**
`besiege("ROOM", "ally", "NAME", TICK)` takes the start as a game tick. The
squad is made in time, waits next door and walks in at that tick, not before.
In a siege with the goal "ally", a healer with nobody of ours to heal heals
the ally's creep in its reach that is hurt most. The squad never uses mass
attack, which would hit an ally's creeps too.

**3. Anybody's nuke.** A nuke kills every creep in the room it lands in. One
seen in flight in a besieged room, an ally's or a stranger's, now clears all
our creeps out 80 ticks before it lands; they go back in afterwards. Until
then they fight on.

**How it was checked.** `npm test`. New tests: the CLAIM creep is never made
before the squad is complete, reaches the controller, blocks it once, and no
second one is made while the block holds; none is made for a room without a
safe mode; with a nuke 300 ticks out the squad is still fighting at 150, is
out of the room at landing and finishes the siege afterwards; in a joint siege
no fighting creep enters before the start tick and the ally's hurt creep is
healed and never attacked.

**Not built.** Taking a different way in from the ally's, bringing what the
ally lacks, withdrawing when the ally does.
