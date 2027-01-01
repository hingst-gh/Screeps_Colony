# 0252: Inside the base, workers stay under the towers' healing and fighters go for the wall-breaker

## What was seen

The Sim Lab compared four wall layouts in 64 matches. The findings
here are from matches on today's wall at level 5 against a boosted
squad of nine (three wall-breakers, five healers, one ranged creep)
that got inside, with safe mode not allowed.

- One match lost the spawn and both towers beside 71,000 energy in
  storage. The ranged creep stood two tiles from the storage. Every
  hauler and builder kept 5 tiles away from it, so the spawn sat at
  105 to 640 of 1,800, no mason or fighter could be made, and no creep
  mended the spawn's rampart while it lost 2,300 a tick.
- In the same match a fighter stood beside a healer and struck it for
  100 ticks, with the wall-breaker two tiles away.
- In another, after six attackers had died, the ranged creep and two
  healers shot one tower's rampart for 700 ticks at 400 a tick and
  took the tower. One builder mends more than that. The towers sat at
  90 and exactly 500 energy the whole time.

## Cause

Workers step away from any armed enemy within 5 tiles. That is right
when the enemy can kill them, and wrong when the towers stand idle
(they cannot out-damage the healers) and could heal a worker faster
than one shooter hurts it. Towers did heal during a fight, but only
above their 500 repair reserve, and they had spent down to it mending
the rampart. So nothing was healed, nobody came near, and the towers
were never filled.

Fighters at a building under attack walked up to an enemy only when
none was in reach, and chose whom to strike by hits.

## What changed

- `DefenseProcess.runCivilians`: while the towers did not fire this
  tick, a worker with at least half its hits stays where the towers
  holding more than 200 energy heal at least what the armed enemies
  near it can deal. `Tuning.WORK_UNDER_HEAL_MARGIN` 1,
  `WORK_UNDER_HEAL_HITS` 0.5.
- Towers with nothing to shoot heal down to `TOWER_HEAL_FLOOR` 200
  during a fight (was the 500 reserve). 200 still pays 20 shots.
- Fighters at the building go to the enemy with WORK parts there first
  and strike it first.

## How it was checked

- Two new tests in `test/colony/Siege.test.ts`, each failing without
  its change. Whole suite passed, 1,035 tests.
- Sim Lab, same squad, today's wall, to tick 2,400, against the commit
  before. Eight matches (two maps, six seeds on one): buildings were
  lost in 5 of 8 before and in 2 of 8 now. The tower case above keeps
  its tower: towers refilled, the rampart mended from 264,000 back to
  396,740, the last three attackers killed.
- A first version with a margin of 1.25 and the 500 reserve hardly
  ever took effect; that is why the floor was lowered.

## What it costs, and limits

- One to three workers were killed in a match, as before. In the one
  match still lost (two wall-breakers alive at the spawn) three died,
  two of them builders beside the spawn, and a tower touched 200.
- The outcome of single matches on that map turns on how many
  wall-breakers die on the walk in; one seed went from nothing lost to
  the spawn lost. The tally is the evidence, not any one match.
- Two wall-breakers at 5,000 a tick on one rampart is still more than
  a level 5 room mends. Safe mode is the answer there; these matches
  had none.

Not yet seen live. It shows only with an armed enemy inside a room of
ours that the towers cannot kill.
