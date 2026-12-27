# 0170: A siege squad that stops growing is not waited for

## Why

In the Sim Lab's replay of PR 278 (level 4 room, no safe modes) the siege looked again 1,700 ticks after its second entry and ordered a new squad of 11. Ten were made in 650 ticks. The eleventh never came. The ten stood at home for another 850 ticks until the limit of 1,500, then the squad was given up: "could not be gathered in time from spare spawn time". 3,000 ticks later the same happened again. About 130,000 energy went into two squads that never left home. The owner's rule is that a siege must not cost the economy.

Why the last creep was not made is not known yet (the home room was not recorded); the simulator thread is asked. This change limits the cost whatever the cause.

## What changed

`SiegeProcess`, while gathering:

- The squad's size and the tick it last changed are kept (`grew`). With energy to spare and at least one creep made, a squad that has not grown for 300 ticks (`SIEGE_GATHER_STALL`, 450 until change 0171; a 50-part creep takes 150 to make) is not waited for.
- If all it lacks is wreckers, and at least two thirds of them stand (2 of 3), it marches: "goes 1 wrecker(s) short". The squad's healing is sized against the defender's fire and is complete; fewer wreckers only make the wall take longer.
- Otherwise it comes home to be recycled, and the siege rests until `besiege("ROOM")` is typed again (`rest`). A squad that was paid for and never left is not ordered a second time by itself. The notice says how many of how many creeps were made.
- The old limit of 1,500 ticks follows the same two rules.

## What to look for

- `explain("Siege")`: "the squad of 10 goes 1 wrecker(s) short", or "only 7 of 11 creeps could be made from spare spawn time in 900 ticks; resting until called again".

## Checks

- New test, both cases: the spawn never gets to the last wrecker (the squad marches within 5 ticks of the stall); the spawn never gets to the last healer (home, rest, nothing more spent in 3,000 ticks, starts again when named).
- Siege tests: 137 pass. Stress sets: 24 of 48 rooms taken, none lost.

## Limits

- A home with so little spare spawn time that each creep takes more than 300 ticks now rests after the first creeps instead of waiting 1,500 ticks. Such a home could not have completed a squad in a creep's lifetime anyway.
- The cause of the missing creep is still open.
