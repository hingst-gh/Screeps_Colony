# 0104: Claims by the owner's rules

## Why
The bot claimed W28S22: one source, right beside the home room, and a
room the home room was already mining. The owner has four room slots
and gave these rules (2026-12-25): two-source rooms are highly
preferred; rooms he has named come first; the remote mining a room
brings and takes away counts; and two claims side by side only in a
war of attrition after losing a claim, or when both rooms are very
strong. A slight bonus for being near stays, but taking a remote
mining room from a colony that has few good ones is "the bigger risk".

## What changed
- **Named rooms.** `designate("ROOM")` and `undesignate("ROOM")` on the
  console (`Memory.designated`). A slot is kept for every named room
  that is not ours yet, even one that cannot be claimed now, and the
  bot picks for itself only with what is left. A named room is claimed
  as soon as it can be, whatever its score, and needs no place on the
  agreed list. `explain("Expansion")` lists them.
- **One-source rooms** are not claimed while the account owns fewer
  than 6 rooms (`EXPAND_ONE_SOURCE_FROM_ROOMS`), unless named.
- **No claim beside a colony of ours**, unless the owner names the room
  (his call in a war of attrition) or both are very strong
  (`ExpansionPlan.strongPair`): two sources each, a mineral we do not
  dig yet, and at least 4 free remote sources around the new room that
  are not also next door to a colony of ours. Open space and how easy
  the room is to defend are in the owner's rule but not in the scouts'
  notes yet, so the test is strict on what it can measure.
- **Score.** Touching a colony is +3 (was +5). New: for each source in
  a room next door to a colony of ours, 6 points come off, rising to 24
  when that colony would have no remote sources left in its other
  neighbouring rooms (`ExpansionPlan.taken`); and 4 points for each
  neighbouring room that a colony of ours also has next door.
- **Scouting before choosing.** A note older than 6,000 ticks now
  counts as not seen (before, such a room was silently refused and the
  choice made without it), and for rooms agreed with the league the
  choice waits up to 20,000 ticks instead of 3,000.
- **Fix.** The miner ordered for a young colony stayed in the parent's
  queue after the room was given up, and a 650-energy miner was made
  for nothing. Such orders are now withdrawn with the settlers'.

## Tests
`test/expansion/ExpansionPlan.test.ts` (score, refusals, strong pair),
`test/colony/Growth.test.ts` ("does not claim the room next door by
itself", "claims the room the owner named").
