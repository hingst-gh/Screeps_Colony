# 0180: Defenders fight at the building once the line is passed

## Why

Self-play, our level 8 siege squad against our own level 4 room with safe modes switched off (Sim Lab, build b8237c3). The squad of eight (20 RANGED_ATTACK, 75 WORK, 105 HEAL parts) broke one rampart and stood at the spawn from tick 1390. The one defender alive then walked from rampart to rampart (16,8, then 12,7, 13,9, 14,6, 19,10, 25,14) and never struck anything, while the spawn was taken apart.

Cause: defenders "fight from the ramparts", each on the free rampart nearest the enemy. With the enemy inside, the nearest free ramparts are on the line behind it, far from the fight. And a defender that is not beside the enemy is not counted when the room looks for a creep it could kill together, so no joint kill is ever found.

## What changed

- When armed enemies stand behind the rampart line, the fighters leave the line. They go to the spawn, tower or storage the enemy is nearest to, step up to the enemy there and strike. Near the tower they are also healed by it.
- Defense says so: "N armed enemies are behind the rampart line".
- The battle model's line "no mix of defenders kills any of the force, so none are made" now says that defenders ordered all the same are there to stand beside wall-breakers and in a breach. Before, it read as if none were ordered while four were.

Nothing about ramparts or their layout changes.

## What it does not change

That room was lost either way. One tower does at most 600 a tick and that squad heals 1,260, so the tower was right to hold its fire, and safe mode is what stops such a squad at level 4. The same runs at level 5 killed four of nine creeps and the squad left; at level 6 nobody got past the wall.

## Tests

`test/colony/Siege.test.ts`: "takes the fighters off the line when armed enemies are behind it". It fails without the change (the fighter ends 8 tiles away).
