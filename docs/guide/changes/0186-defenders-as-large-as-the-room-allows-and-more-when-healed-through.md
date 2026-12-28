# 0186: Defenders as large as the room allows, and one more when the enemy heals through them

## What was seen

Sim Lab, first level 8 comparison (our bot as defender, commit d5dfedf, scripted tier 3 attackers, no safe mode in the test). Against a ranged squad of eight creeps, each 15 RANGED_ATTACK, 15 HEAL and 10 TOUGH, all boosted, our six towers spent 180 energy in 20,000 ticks, in all 18 matches. Our creeps did no damage at all for 4,500 ticks. The 10-million rampart fell after about 3,400 ticks and a core building in every match.

## Why

Three things in a row, each right on its own:

1. Towers hold fire on a creep that is healed in full. Six towers do about 2,700 at that distance, and the squad heals 2,880 on one creep before its TOUGH parts are counted. Right: firing would only empty the towers.
2. Defenders are ordered by playing the fight ahead. With nothing that kills even one creep, none are made. Right: they would only stand there.
3. Defender bodies stopped at 10 ATTACK or 10 RANGED_ATTACK, the size of a level 5 room. A level 8 room has 12,900 energy a spawn and three spawns, and answered with the same 100 damage a tick each. That was the fault.

## What changed

- **Bodies.** A close-combat or ranged defender now takes the whole body the energy allows, up to 25 weapon parts and 25 MOVE (3,250 and 5,000 energy). In the battle model four such ranged defenders with the towers kill that squad in 78 ticks. The live rooms, at level 5, get 13 ATTACK instead of 10; their ranged defenders stay at 9.
- **One more when the model was too hopeful.** The model stands the enemy in a row, where each creep is healed by its two neighbours. A real squad stands in a block and is healed by three. So the answer is now checked against the fight: while the defenders asked for all stand, an enemy is within 4 tiles of one, and nothing has been worth firing on together for 100 ticks (`DEFENDERS_MORE_AFTER_TICKS`), one more ranged defender is ordered, up to 4 for each spawn of the room. The count is dropped when the enemy is gone.
- Nothing changes on ramparts or their layout, and the towers' hold-fire rule stays.

## Not known yet

Whether four to twelve full ranged defenders really kill that squad. The model says four; my own sum for a tight block says nine or so without boosts. The Sim Lab can replay the same matches on this version. If it takes boosts on our side (three boosted ranged defenders would do), that waits for labs at level 6 and up, where fresh defenders already pass the labs.

## Tests

`test/combat/BattleSim.test.ts`: "kills a boosted ranged squad with a level 8 room's defenders, which a level 5 room's cannot touch". `test/colony/Siege.test.ts`: "orders one more ranged defender after a while with nothing worth firing on, up to the limit for its spawns". `test/defense/ThreatModel.test.ts`: body sizes.
