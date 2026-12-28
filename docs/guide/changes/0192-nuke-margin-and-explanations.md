# 0192: A larger margin against nukes, and the nuke in the explanations

## What was seen

The Sim Lab dropped a nuke on a level 8 base of ours and sent two tier 3 ranged squads in five ticks after it landed.

- The core buildings survived the nuke. The rampart over the building on the landing tile was 6% above the blast, so about 200,000 hits were left over it afterwards. A tier 3 squad does 4,800 a tick.
- `explain("Defense ROOM")` said nothing about the nuke at any time. The rampart needs were listed under `explain("Nukes ROOM")`, which nobody would think to ask.
- Seven extensions and a link in the blast had no rampart. That is on purpose, but nothing said so.

On the day's later code (changes 0187 to 0190) the same match was held with nothing lost but those eight buildings; before, the line fell 3,100 ticks after the landing.

## What changed

- The margin on top of the blast is 1,000,000, was 200,000. It costs 8,000 energy more for each building kept.
- Where the controller level's limit leaves no room for the whole margin, the rampart is raised to the limit. Before, such a building was given up although a rampart could have taken the blast.
- `explain("Nukes ROOM")` now also counts the buildings left to the blast and says why, names the room the creeps wait in, or says that there is none.
- `explain("Defense ROOM")` has a line pointing there while a nuke is on its way.

## Still open

The Sim Lab saw every creep die at the landing. The bot has had a rule since earlier that walks them to a room next door 300 ticks before. Whether that rule ran in the test world, and whether the eight lost buildings came back afterwards, is asked of the Sim Lab.

## Tests

`test/defense/NukePlan.test.ts`: "raises as much of the margin as the level's limit leaves room for".
