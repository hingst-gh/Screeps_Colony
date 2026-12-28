# 0187: Builders mend the rampart under fire; the model stands a squad two deep

## What was seen

The Sim Lab replayed the level 8 matches on change 0186 and recorded one. The larger defenders changed nothing: the line rampart fell at about tick 3,100 and a core building after it, as before. In the recording, ticks 400 to 1,000:

- Five full-size defenders stood on the line and struck every tick. Three reached one creep, 2,250 damage; its TOUGH parts let 675 through and the squad healed 2,880 or more. Nobody died. 88 defender creeps were made in the match, 173,300 energy, for nothing.
- The rampart beside the enemy lost about 1,900 a tick.
- Six builders with 30 WORK between them, enough to mend 3,000 a tick, mended the young ramparts over the towers and other buildings. None mended the rampart being broken.

## Why

1. Under siege a builder took "the most damaged rampart", meaning the lowest in the room. In a grown room the ramparts over buildings are far lower than the line, so the line was never chosen.
2. A worker within 5 tiles of anything armed steps away. A rampart can only be mended from 3 tiles, which is 4 from an enemy standing against it. So a builder could not have stayed there anyway.
3. The battle model stood the squad in a row, where each creep is healed by two neighbours. That is how it came to promise that four ranged defenders would kill eight.

## What changed

- **Which rampart.** With an armed enemy in the room, builders mend the lowest rampart within 3 tiles of an armed enemy. Only when there is none do they take the lowest in the room.
- **Standing there.** Behind a closed rampart line (every tile of the line standing, no armed enemy inside), a worker steps away only from a creep that shoots, and only within its 3 tiles. Elsewhere the 5 tiles stay.
- **The model.** Creeps that only shoot and heal are placed two deep. For the recorded squad the model now says what the match showed: twelve full ranged defenders hurt none of the eight, so none are made, and four of them would be killed.
- No change to where ramparts stand or how high they are raised.

## The sum

The squad costs its owner about 110 energy a tick in bodies and boosts. Mending 1,900 a tick costs us 19. A level 8 room earns 20 from its own sources and has storage behind that.

## Not known yet

Whether the builders hold their tile or get pushed about; whether six of 5 WORK are enough against two waves at once (about 3,800 a tick); whether a larger builder body is worth it at level 8. The Sim Lab is asked to replay.

## Tests

`test/colony/Siege.test.ts`: "has a builder mend the rampart the enemy is breaking, from behind the closed line, not the lowest rampart in the room". `test/combat/BattleSim.test.ts`: "stands a squad that only shoots and heals two deep...".
