# 0140: Mixed squads, chosen to win at the least cost

## Why

The owner asked whether guards are the only thing on the table, what a
guard consists of, and to be able to mix and match a team's composition
and bodies to win a fight efficiently. Until now the answer to a group
in a room we use was a number of identical guards, found by arithmetic.

## What changed

- **Three kinds of squad creep.** Guard (3 ATTACK, 1 RANGED_ATTACK, 4
  MOVE a set, 590 energy), ranged guard (1 RANGED_ATTACK, 1 MOVE a set,
  200 energy) and the new healer (1 HEAL, 1 MOVE a set, 300 energy, body
  kind `medic`). Each is built as large as the home room allows.
- **The cheapest mix that wins** (`src/combat/SquadPlan.ts`). Every mix
  of the three kinds up to six creeps is listed by cost. From the
  cheapest up, each is played in the battle model that already tests
  attacks on our rooms, against the enemy creeps as seen one by one
  (Intel now notes each Invader's parts). The first winner is taken. A
  mix whose damage cannot beat the group's whole healing is skipped
  without playing it, and at most 40 mixes are played, so the choice
  costs little CPU; it is kept for 100 ticks while the group is the same.
- **One evaluation for Invaders and players.** Against a hostile
  player's raiders the squad is held to ranged guards and healers.
- **Worth.** As before: a squad costing no more than two guards goes at
  once, a dearer one when the room's sources pay for it in the time won.
  A room shut by the enemy still counts with the sources noted there.
- **Healers in the field.** A healer mends the most hurt creep of ours
  within three tiles and keeps beside the fighters.
- **By hand.** `squad("ROOM", guards, ranged, healers)` sets a room's mix,
  `squad("ROOM")` clears it, `squad()` lists. `explain("Guard ROOM")`
  shows what the battle model expects of it.

## What it means in numbers

The healer group seen next door (four healers, 25 HEAL, two weak
fighters): four guards for 2,360 energy at 800 spawn capacity, two
larger guards at 1,300. Three small guards do 300 damage a tick against
300 healed, so they are never sent.

## Limits

- Bodies are always the largest the room can make; smaller bodies and
  boosts are not yet among the candidates.
- The battle model is a simplification (open ground, no walls or swamp).
- Two colonies still do not combine their creeps into one squad.
- Not yet seen live.
