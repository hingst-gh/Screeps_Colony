# 0147: Squads stage, and learn from a loss

## What happened live

Tick 75789524 to 75789874, W27S22, one Invader: 2 TOUGH (boosted with
GO), 5 MOVE, RANGED_ATTACK (KO), WORK (ZH), ATTACK (UH), 1,000 hits.
W26S23 sent guards one after the other. The first two died (1,100
energy of guards, 1,890 with a miner and scouts). The second had lost
all its ATTACK parts at 320 hits and wandered beside the Invader for
90 ticks until it died. The third killed an Invader that was already
nearly dead.

## Why

1. **The Invader was undercounted.** Its weapons were counted at their
   boosted worth (2 ATTACK, 2 RANGED_ATTACK), but the battle model
   built it from those parts and as many MOVE alone: 8 parts, so 800
   hit points instead of 1,000, and its weapons began to fail after
   400 damage where the real one keeps them for 700. Its boosted TOUGH
   (which lets only 70% of the damage through) was not noted at all.
   Against that weaker picture one small guard was enough, by a
   margin the real creep ate up.
2. **Nothing was learned from a loss.** After each death the same
   answer came out: one guard. So they went one at a time.
3. **A guard without weapons kept "fighting".**

## What changed

- **All of the Invader is counted.** The scouting note for each Invader
  now also holds the hits of its boosted TOUGH parts and what they let
  through. In the squad's battle model an enemy seen with more hit
  points than its known parts hold gets the missing parts in front,
  as on the real creep.
- **A loss counts.** A guard that dies in a room while its enemies live
  is remembered for 1,500 ticks: the group is counted 50% stronger
  (parts and hit points) for each guard it killed, up to three. The
  squad line in `explain("Guard ROOM")` says so.
- **Staging (the owner's rule: nobody goes in alone).** A squad of more
  than one creep acts only while complete. It gathers at home, walks
  to the room before the target where that is not home, and enters
  when all of it stands there; the first through the door waits just
  inside for the rest unless an enemy is within 6 tiles. When it has
  lost a creep the rest pull back to the staging room, a replacement
  waits with them, and they go in when the squad wanted by the new
  evaluation is complete. After 600 ticks of waiting in the staging
  room they come home and wait there.
- **Unarmed guards come home.** No ATTACK, RANGED_ATTACK or HEAL part
  working and no healer of ours within 3 tiles: the creep walks home
  and is taken apart at the spawn.

## Checked

- The live Invader, as now counted, gets a squad costing more than the
  590-energy guard that lost, and that squad wins in the model.
- Simulator (`test/defense/GuardLoss.test.ts`): a guard whose weapons
  are gone walks home and is taken apart; a killed guard makes the
  group count 50% stronger; after a loss the survivor leaves the room,
  and the two go in again together with nobody fighting alone.

## Limits

- A job the evaluation gives to one creep still goes alone; after a
  loss its successor is sized against the stronger count.
- Squads made by two colonies follow the rule since the follow-up to
  this note (PR 255): both parts' creeps are counted, each part stages
  in the last room of its own way, and all pull back after a loss.
- Strongholds already stage: the squad is made within a time limit,
  meets in the room beside the stronghold, goes in together, pulls
  back together to mend, and the attack is called off when a creep is
  lost (`StrongholdProcess`). Sieges form up in a staging room too
  (`SiegeProcess.stagingRoom`); the siege thread was asked to check
  its handling of replacements against this rule.
- A squad that is never completed waits at home; there is no further
  limit there, the job ends when the enemy is gone.
- The simulator's Invaders do not fight back, so the strength of the
  new count rests on the battle model and the one live fight.
