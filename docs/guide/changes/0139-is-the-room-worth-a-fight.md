# 0139: Is the room worth a fight? One evaluation for Invaders and player forces

## What was seen live (tick 75787356 on)
An Invader group with much healing (four healers, 25 HEAL counted, and
two weak fighters, 4,910 hits) held a remote room. The bot sent nobody:
"Too strong for 2 guards of 8 parts". Four such guards would have won
for about 2,360 energy; the room's source nets about 9,000 in the 1,500
ticks the group lives. Meanwhile the colony made a miner and five haulers
(4,550 energy) for a source behind that room, and they stood at home.
A neighbour sent guards one or two at a time and lost eleven.

The owner's words: "We need to evaluate defenses the same way we would
evaluate a fight against and enemy player force for that room if it is
economical to do so."

## What changed
- `GuardPlan.answer`: one evaluation for any force that shuts a room we
  use. One or two guards go as before. Beyond that it finds the smallest
  squad of up to six (`GUARD_SQUAD_MAX`) that wins, and sends it when its
  cost is no more than what the room's sources bring in the time won.
  Time won: until the last Invader dies of age (now noted when they are
  seen), or a creep's life for a hostile player's force; less the time to
  make the squad and walk there.
- The same evaluation serves a hostile player's raiders where we dig
  (ranged guards), which were also held to two.
- A room we own that cannot defend itself gets any squad that wins.
- A squad gathers at home and goes in together.
- A colony that cannot answer writes that down (`guardHelp`); a colony of
  ours within two rooms evaluates the same group with its own guards.
- No new crew is ordered for a remote source while its room or a room on
  the way is unsafe.

Who may be fought has not changed: Invaders, and players marked Hostile.
Never a Neutral player, an ally or a league partner.

## Limits
- The sum is arithmetic, not the battle model of the attack test: it
  keeps the group's healing constant while healers die, so it errs on
  the careful side.
- The squad is made by one colony. Two colonies do not yet combine
  guards for one fight.
- A league partner's guards posted in an agreed room do not mask it for
  us (that rule applies outside the agreed rooms only).

## Tests
`test/defense/GuardPlan.test.ts`: the group seen live gets four guards
with 1,400 ticks left and none with 300; a force nothing beats is left;
small groups are answered as before.
