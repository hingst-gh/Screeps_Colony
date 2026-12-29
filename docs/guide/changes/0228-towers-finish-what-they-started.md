# 0228: Towers finish what they started

## What was seen

W26S23, ticks 75846117 to 75846141: the first big Invader with a healer (16 TOUGH, 25 MOVE, 3 RANGED_ATTACK, 4 WORK, 2 ATTACK, and beside it 25 MOVE, 25 HEAL; 5,000 hits each). The tower killed both in 24 ticks. On the way it left the attacker at 1,760 hit points for the healer for three ticks (75846130 to 75846132), and the attacker was back at 2,660.

Each tick the towers chose the enemy that takes the most damage after its healing. As the two moved, that changed from one to the other, and damage left on a creep was mended while the towers looked away.

## What changed

While the enemy the towers shot last tick still takes damage after its healing, they stay on it, even when another now takes more. An enemy with CLAIM parts, an enemy's power creep, and the one the defenders have marked still come first, and an enemy whose healing now covers the shots is dropped as before.

Also: the guide now says that the guard's 12-tick chase count runs only within 3 tiles and while the gap is not closing (change 0225).

## Files

- `src/defense/TowerPlan.ts`: option `last`
- `src/processes/colony/DefenseProcess.ts`: passes last tick's target
- `test/colony/Decisions.test.ts`: one test
- `docs/guide/how-it-works.md`

Not yet seen live.
