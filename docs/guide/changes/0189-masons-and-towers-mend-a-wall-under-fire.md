# 0189: Masons and idle towers mend a wall under fire

## What was seen

Third Sim Lab replay, on change 0188, from a saved state of a staffed level 8 colony with 500,000 in storage. The builders now live: two or three hold the row behind the rampart for the whole siege. But the rampart still loses about 2,950 a tick to one wave and 4,660 while two overlap, and the mending took 150 off that. It fell 370 ticks later than before.

Three reasons, all in the Spawn and Build explanations the Sim Lab printed:

- A full-size builder is 5 WORK, at level 8 as at level 4. Six of them mend 3,000 a tick only if all six stand in reach and never fetch energy.
- Only four to six tiles are both within 3 of the rampart and out of the enemy's reach. The rest of the builders stood behind with nothing to do.
- All three spawns were idle ("every wish is filled") and the six towers had nothing to shoot.

## What changed

While an armed enemy is breaking a rampart and storage holds more than 15,000 (`WAR_STOCK_ENERGY`):

- **Masons.** 3 large builders are made (`SIEGE_MASONS`), up to 16 WORK, 16 CARRY and 16 MOVE (3,200 energy), in rooms with at least 1,600 energy a spawn. Three mend 4,800 a tick while they stand there. A builder with under half the WORK of the largest one leaves the safe tiles to them.
- **Towers mend.** A tower with nothing worth a shot and nobody to heal mends the lowest rampart within 3 tiles of an armed enemy, from energy above 500. At the distances of the test base that is about 2,700 a tick from six towers for 60 energy.

Below the stock neither happens: what is left is for shots and defenders.

## The sum

Mending 4,700 a tick costs about 50 energy a tick by masons, or 100 by towers. The squad costs its owner about 110 a tick for each wave in the room. So holding is about even against two waves and cheap against one, and the storage of a grown room lasts several thousand ticks of it. If the enemy keeps it up for longer than that, the wall falls anyway; that is what safe mode and boosted defenders are for.

## Not known yet

Whether the wall holds in the replay. Masons walk to storage every 50 ticks; a hauler bringing energy to them would nearly double their work, and is the next step if needed.

## Tests

`test/colony/Siege.test.ts`: "makes masons and has an idle tower mend the rampart under fire, while storage is well stocked". `test/defense/ThreatModel.test.ts`: mason body.
