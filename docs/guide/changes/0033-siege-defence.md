# Change 33: defending against a siege

## What was seen live

Casualkilla420 besieged the home room. Two healers and a ranged creep
stepped in and out over the east border, drawing tower fire that their
healing undid, until the tower was nearly empty. Three wreckers with 12
WORK parts each, another ranged creep and a CLAIM creep waited one room
over. The bot rated all this as "threat 1, none able to do damage",
because it only judged who stood in the room on that tick. Storage held
373 energy. Safe mode was started by hand; the bot's own rule (a spawn
or tower under half health) would have come too late, since 36 WORK
parts remove 1,800 hits a tick.

## What changed

All of these are general rules. None names a room or a player.

1. **A waiting force counts.** Enemy creeps that left over the room's
   edge are counted as present for 300 ticks, together with what a
   hostile player was last seen keeping next door. One that vanished in
   the middle of the room died and is forgotten. The threat level is the
   higher of what stands in the room and what waits.
2. **Towers stop feeding the healers.** No shot that would be healed in
   full, however much energy the tower has. No shot at a creep within 2
   tiles of the edge unless it kills. Defenders' damage is added to the
   sum, and under safe mode (where enemies cannot heal) towers shoot
   freely.
3. **Safe mode earlier.** Also when the towers cannot hold and an
   attacker is within 4 tiles of a spawn, tower or storage, and when an
   enemy CLAIM creep comes within 6 tiles of the controller during an
   attack.
4. **Energy for defence.** While a force counts, upgraders get nothing.
   At war, storage first fills to 15,000.
5. **War footing.** A player who attacked a room of ours within 50,000
   ticks: ramparts to 3 times the usual goal (300,000 at level 4) and
   before other building, two builders on them, and 2 defenders ready
   where the towers did not hold before.
6. **Defenders fight from the ramparts**, on the one nearest the enemy,
   striking wall-breakers first.

## Added after the first live check

The first version raised walls and filled the stock from the same
income, so storage stayed empty (27 energy). Now there is an order:
walls to the usual goal, then the 15,000 stock, then walls to the
higher goal from what storage holds above the stock, then upgrading.
A builder with nothing to build no longer upgrades while energy is kept
for defence. `explain("Walls ROOM")` shows the goal in force.

## Added after the second live check

Two builders gained about 450 rampart hits a tick while the spawn stood
idle and storage grew: labour was the limit, not energy. At war with
weak ramparts there are now 4 builders, and haulers top towers up to
950 of 1,000 instead of letting them sink to 800.

## Added after the war order was seen to leak

When storage passed 15,000 the bot ordered three upgraders, which took
the energy meant for the higher walls, and the line flipped each time a
builder took a load. Now upgrading waits at war until every rampart is
within a tenth of the war goal, and raising starts at 15,000 and only
pauses when storage has sunk to 12,000.

## Scouts stay out of an enemy's rooms

A scout walked into the enemy-held room next door every 3,000 ticks and
was shot each time. A room where a player's armed creeps were met, or
that a player at war with us owns or reserves, is now looked at ten
times less often, and never while its danger mark is fresh.

## A gap for upgrading too

With the walls done, upgraders were ordered at 15,000 in storage and
left idle as soon as it dipped under. At war upgrading now starts at
30,000 and stops at 15,000, which also leaves a larger stock for the
hours after safe mode ends.

## A room that used safe mode keeps more

Storage reached 30,000 sooner than expected and four upgraders spent it
back to 13,000 in 600 ticks, shortly before safe mode ends. While a
room's safe mode runs or cools down (it cannot start another), the
lines are now 60,000 to start upgrading and 40,000 to stop. The
downgrade guard still applies.

## War is tied to the player, not the room

War footing ended by itself when the young colony whose raid had
started it was lost: the check looked for acts in rooms owned now. The
mark is now kept on the player (`war` in their record), set by an attack
on a room owned at that time and by a fighting force of a hostile
player standing in one, and it lasts 50,000 ticks whatever happens to
the room or to the short list of acts.

## Defenders just in time

The first version ordered the two defenders 1,000 ticks before safe
mode ended, which spent about 60% of their 1,500-tick lives under its
protection (Drenin's catch). The order now comes the time it takes to
make them plus 100 ticks before the end. Replacements are ordered early
enough to remake all of them before the first dies. And once the
ramparts are at the war goal no defenders stand waiting at all: 300,000
hits take 36 WORK parts about 166 ticks, longer than the 120 it takes
to make two defenders, so they are ordered on sighting a force.

## Why

- A siege is won on energy. Every wasted tower shot and every unit sent
  to the controller is one the wall does not get.
- Wreckers must stand next to a rampart to break it. A close-combat
  defender on that rampart (300 damage a tick at this level) plus the
  tower out-damages the 144 healing seen, where the tower alone at the
  border (150) did not.
- War footing outlasts hostility on purpose. Hostility fading means the
  bot stops firing first, which is the diplomatic rule. Being ready
  costs the other player nothing.

## Choices that are mine

- The numbers: 300 ticks of memory, 2 tiles of edge, 4 and 6 tiles for
  safe mode, 15,000 stock, 3 times rampart goal, 50,000 ticks of war
  footing, 2 defenders. All in `src/config/Tuning.ts`.
- Upgrading waits behind walls and stock at war. At level 4 the second
  tower (level 5) is about 340,000 energy away, more than the room earns
  before safe mode ends, so walls are the better use.

## Not done yet

- Ranged or healing defenders, and repairing the rampart under attack
  with priority.
- Looking into the room next door on purpose during a siege: the bot
  knows what waits there only while one of its creeps can see it.
- Recovering a room once its walls are breached and safe mode is spent.
