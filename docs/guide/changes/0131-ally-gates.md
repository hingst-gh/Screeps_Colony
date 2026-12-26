# 0131: Gates in the rampart line for the league

## Why
The owner asked for a way to let allies through our ramparts without
letting hostile or neutral creeps in. Until now nobody but us could
cross the line. In W29S24 it shuts the road between the room's top and
bottom, so a league member had to go round by another room, which the
league terms ask us not to cause. This replaces the choice made in 0045
(league passage), which left ramparts private and only drew the line
tighter where that opened the road.

## What the game allows (checked in the game's engine source)
- A rampart is private (only our creeps pass) or public (every player's
  creeps pass). There is no "allies only".
- An order to open or shut a rampart takes effect before the same
  tick's moves are decided. So a gate shut this tick is shut before
  anyone can step on it this tick. An ally's bot sees an opened gate
  one tick later, so a gate has to stand open at least two ticks.
- A creep standing on a rampart that turns private stays there, can
  step off to either side, and cannot come back. Any creep on any
  rampart is shielded by it: shots hit the rampart. An enemy on an
  open gate of ours would be protected by our own rampart, so a gate
  must never be open while one could reach it.
- Other players' standard path search treats our private ramparts as
  walls. An ally's creep will not plan a way through a shut gate; it
  walks as close as it can get and stops.

## What changed
- New process "Gates ROOM" in every colony (`GateProcess.ts`), rules in
  `src/defense/GatePlan.ts`, the book of open gates in
  `src/defense/Gates.ts`.
- A league creep within 2 tiles of the line gets the ramparts it could
  step on (or the one straight ahead of it) made public. They shut 3
  ticks after it has moved on.
- A league creep anywhere in the room that says "gate" aloud
  (`creep.say("gate", true)`) gets the rampart nearest to it. This is
  for bots that stand still when they find no path.
- Where the line shuts a road through the room, one way across is
  worked out (the fewest steps from one side's exits to the other's)
  and its gates open for any league creep in the room, for the first
  150 ticks of its visit. Its path search can then see the whole way
  before it sets out.
- Nothing opens, and everything open shuts in the same tick, when: a
  creep of any player outside the league is in the room (neutral,
  hostile, Invader, an ally who is not a league member), the threat
  level is above 0, we are at war, an enemy force was seen here or
  next door in the last 300 ticks, or the CPU bucket is under 2,000.
- A gate is only ever a rampart of the line with nothing built under
  it. Ramparts over buildings and beside the controller never open.
- Armed league creeps (ATTACK, RANGED_ATTACK or CLAIM) are let through
  only in a room where our line shuts the road. Elsewhere they have no
  reason to be inside the line.
- A creep that stays beside the line for more than 30 ticks is parked
  and gets no gate until it has moved away. A member with a hostile
  act noted in the last 100 ticks gets none. A member dropped from the
  league gets none from the next tick.
- Fail-shut: the process must say every tick that a gate may be open.
  The main loop shuts every gate not spoken for, at the end of each
  tick and again at the start of the next, so a failed or skipped
  process, a sleeping one or a tick cut short all end with the gate
  shut. An order is only sent when a gate changes, so an open gate
  costs CPU twice, not every tick.
- Any rampart of ours found public that is not a gate is shut. A
  rampart you open by hand in the game client will not stay open.
- Console: `gates()` shows the state, `gates("off")` switches the
  feature off, `gates("unarmed")` keeps armed league creeps out
  everywhere, `gates("on")` is the default. `explain("Gates ROOM")`
  shows one room and who was refused.

## The risk that is left
- The bot not running at all for several ticks in a row while a gate
  is open and a stranger arrives. The line stands at least 2 tiles
  from the room's edge, so one lost tick is covered (tested); two or
  more in a row may not be, where the gate is that close to an exit.
  The bucket limit keeps gates shut when lost ticks are likely.
- The league members themselves. A creep let inside can dismantle or
  attack from there. Ten hostile acts in 100 ticks (a hit on a
  building counts three) end the league and the gates with it.
- A stranger that parks in the room keeps the gates shut for the
  league as long as it stays.

## For the league
Tell them: walk up to our wall and wait two ticks, or have the creep
say "gate"; it opens only while nobody else is in the room.

## Tests
`test/defense/Gates.test.ts`: the rules one by one, a small world with
the engine's two rules (orders before moves, private ramparts block),
a stranger racing for an open gate with zero, one and two lost ticks.
