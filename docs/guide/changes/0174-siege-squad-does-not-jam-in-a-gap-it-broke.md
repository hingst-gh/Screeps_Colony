# 0174: A siege squad no longer jams in the gap it has just broken

## Why

The Sim Lab replayed change 0172 against our own level 4 room with the home room recorded. The squad broke the outer rampart at 10,3 in 95 ticks. The plan then moved on to the tower's rampart, 13 tiles inside. What followed:

- One ranged fighter walked through the gap alone and died 20 ticks later, eight tiles in.
- The other nine creeps stood at the gap for 250 ticks at full health, then left.

The squad's orders were replayed from the recording, tick by tick. Two causes:

1. Healers and ranged fighters wait for the wreckers to lead: none may be nearer to its place than the furthest wrecker is to its own. The healers stood in and around the gap, which is one tile wide, and were nearer than the two wreckers behind them. So the healers waited for the wreckers, and the wreckers could not pass the healers. Two healers changed places in the gap every tick.
2. A ranged fighter walks up to "a blocker or defender in the open near our wall". The wall was now the tower's rampart, and a hauler stood beside it. The rule had no limit on how far away the fighter itself was.

## What changed

- `SquadBrain` keeps the wreckers' furthest distance to their tiles and the tick it last shrank (`state.lag`). When it has not shrunk for `SIEGE_JAM_TICKS` (4) and the wreckers are not at their tiles, nobody waits for the wreckers: healers and ranged fighters go on to their own places and clear the way. As soon as the wreckers come nearer, the old rule holds again.
- A ranged fighter steps up to an unarmed creep in the open only when that creep is within `SIEGE_STEP_UP_RANGE` (5) of one of the squad, which is what a blocker is. Armed defenders in the open near the wall are walked up to as before; two tuned fights depend on it.

## What to watch

- While the jam rule holds, healers are ahead of the wreckers for a few ticks. Under tower fire that is a risk taken on purpose: standing still at the gap was worse.
- An armed defender standing in the open deep inside can still draw a ranged fighter forward. Not seen yet.
- One stress room (early home, tier 1) changed from won to refused, and that comes from change 0173, not from this one: the home's own crews leave too little spawn time for the squad, so it is not started. 23 of 48 rooms are taken, none lost.

## Tests

`test/siege/squad.test.ts`: "does not let healers who wait for the wreckers stand in the wreckers' way, and sends no ranged fighter after a far hauler".
