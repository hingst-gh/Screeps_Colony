# 0223: A guard no longer chases an Invader that shoots and keeps its distance

## What was seen

W25S21, ticks 75831812 to 75831878. One guard (5 TOUGH, 14 MOVE, 6 ATTACK, 2 RANGED_ATTACK, 1 HEAL, 1,780 energy) killed the first of two Invaders. The second (2 TOUGH, 5 MOVE, 3 boosted RANGED_ATTACK) stayed two to three tiles away. The guard lost 48 hit points a tick, dealt 14 to 20 with its two RANGED_ATTACK parts, never got beside it and died. Cost: the guard, and about 480 ticks of two sources not dug.

The battle model had forecast a win in 15 ticks. Replaying the fight in it tick by tick showed why:

- **The Invader was modelled half dead.** Its three boosted parts are counted at boosted worth (6), and the model gave it a part for each: 16 parts for 1,000 hit points. Six parts, four of them MOVE, started the fight destroyed, so the model had it limp.
- **Its MOVE parts did not count the TOUGH in front.** Too slow again.
- **It only kept away from a slowed fighter.** A creep that shoots and cannot strike stood still for a healthy close fighter.
- **A squad with a guard was never played against an enemy that backs off.** Only squads of plain close fighters were (change 0185).

## What changed

- **The modelled enemy fits its hit points and walks at full speed.** No more parts than its hit points stand for; boosted parts are folded into fewer, stronger ones; a MOVE for every other part.
- **An enemy that only shoots keeps away from every close fighter.**
- **Every squad with close fighters must also win against an enemy that backs off.**
- **A close fighter that is losing a chase says so.** When it has not got beside its target for 12 ticks (`GUARD_CHASE_TICKS`) and would die before our shooting in the room kills the target, the fight is counted as lost there, as if a guard had been killed: the group is counted 50% stronger, a larger squad is chosen, and the staging rule pulls the guard back to wait for it. It mends itself meanwhile.
- **A fighter with a HEAL part of its own gets its boost.** Its kind was read from the HEAL part first, so it was looked up as a healer and left the labs unboosted. Found by a test that the corrected model sent another squad through.

With these, the model replays the live fight as it went (the guard loses 48 hit points a tick and never closes). For that pair of Invaders it now chooses, from a room of 1,800 energy, a guard and a ranged guard (2,980 energy, win in 34 ticks, nothing lost); from 2,300 up, one ranged guard (2,000 energy).

## What it costs

Squads against Invaders that shoot cost more than the lone guard did (2,000 to 2,980 against 1,780). A small ranged Invader now draws a ranged guard of 800 energy where a close fighter of 380 was sent.

## Files

- `src/combat/DefencePlan.ts`: `raider` body
- `src/combat/Playbooks.ts`: the "dodge" habit
- `src/combat/SquadPlan.ts`: `play`
- `src/processes/colony/GuardProcess.ts`: the chase rule in `fight`, the kind lookup at the labs
- `src/config/Tuning.ts`, `types/memory.d.ts`: `GUARD_CHASE_TICKS`, `chase`
- `test/combat/SquadPlan.test.ts`, `test/defense/GuardLoss.test.ts`: the live case, the chase rule

Not yet seen live.
