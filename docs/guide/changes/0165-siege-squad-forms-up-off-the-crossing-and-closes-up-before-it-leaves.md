# 0165: The siege squad forms up off the crossing, closes up before it leaves, and says why it stays home

From the first self-play runs in the Sim Lab: our own siege code, a
level 8 squad of eight, against our own level 4 room. The squad was
never repelled by the defense. It went home whole after five ticks at
the wall, and no second squad came. The trace of that run (def4)
showed four faults on the attacking side.

## What the trace showed

1. **The squad queued on the border.** It crossed in single file at
   the edge of an opening. The rule was "everybody walks to within one
   tile of a point two tiles in from the crossing". Here that point lay
   on the defender's rampart line. Two creeps filled the tiles beside
   it, the next three stood on the tiles just inside the crossing, and
   the creeps behind them arrived on the exit tile with nowhere to
   step. The game carried them out and in again for up to 15 ticks. Two
   more went looking for another way round, 18 tiles east.
2. **It left though it had the healing.** One wrecker stood at the
   wall while the healers were still two to four tiles back. Healing
   in reach was below the 330 damage a tick for three ticks, and the
   stop rule ended the siege. All four healers beside it would have
   covered that fire.
3. **No second entry, and no reason given.** The squad may pull back,
   heal next door and go in once more. That was refused, and nothing
   said why.
4. **Squads made for a way that cannot be walked.** In another run the
   route was shut. Squad after squad was made until the budget of
   136,500 energy was gone; nobody arrived.

## Change

- **Forming up** (`src/siege/FormUp.ts`). Every creep gets a tile of
  its own, reached on foot from the crossing, at least three tiles
  from the crossing and never beside a wall or rampart. Tiles are
  handed out farthest first to the creep nearest, so the creep in front
  goes deepest and nobody has to pass in a narrow passage. A creep on
  an exit tile steps straight in, and no path runs along the border.
  The squad advances once everybody stands on or beside its tile, or
  after 40 ticks as before.
- **Closing up before leaving** (`SquadBrain`). When healing in reach
  is short, but the healers within five tiles would cover the damage
  beside the creep, the struck creep falls back to them and the ticks
  are not counted, for at most six ticks in one spell. Not against
  defenders who came out and stand beside it: they follow.
- **A refused second entry says why**, in the notification and in
  `explain("Siege")`: too few creeps young enough, cannot be done as
  judged with what the fight showed, too many extra creeps, budget
  spent, home short of energy.
- **A squad that does not meet** in the room next to the target within
  four times the estimated walk (plus 300 ticks) comes home to be taken
  apart, and you are told. The wait before the next try is then four
  times as long. After two such squads in a row no more are made until
  you type `besiege("ROOM")` again.

## Checked

- Replay of the def4 entry on that ground, in the test world where
  creeps block each other and exit tiles carry a creep across
  (`test/siege/formup.test.ts`): old rule 80 border changes, one creep
  28 of them, never in place within 60 ticks, six creeps beside the
  ramparts. New rule 0 border changes, all eight in place by tick 12,
  none beside a rampart.
- Battle model (`test/siege/squad.test.ts`): a wrecker at the wall with
  its healers four tiles back under one tower. Without the allowance
  the squad leaves; with it the squad closes up, breaks the wall and
  loses nobody.
- Whole siege with the way out of home shut
  (`test/siege/process.test.ts`): the first squad is called home after
  under 1,200 ticks, the second likewise, no third is made, and naming
  the room again starts a new look.
- The 48 stress sieges of walled rooms: 24 won before and after, no
  creep lost in either; most take 2 to 4 ticks longer (the walk to the
  tiles), two finish about 200 ticks sooner with one creep fewer.

## Not changed

- When the defender's towers open fire on armed strangers. That
  touches the rule that armed strangers get the first shot and waits
  for the owner's answer.
- Movement at the wall still uses the game's own `moveTo` for each
  creep. If the next self-play run shows creeps blocking each other
  there, that is the next step.

## Where to change it

`SIEGE_FORM_UP_DOOR`, `SIEGE_FORM_UP_REACH`, `SIEGE_CLOSE_RANGE`,
`SIEGE_CLOSE_TICKS`, `SIEGE_MARCH_FACTOR`, `SIEGE_UNMET_LIMIT` in
`src/config/Tuning.ts`.
