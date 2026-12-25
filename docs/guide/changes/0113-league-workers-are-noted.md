# 0113: League members' workers are noted in the scouts' notes

## Why
The league mask (change 0111) did not name W28S25, the room where we
had taken Psyche's source. Cause: creeps of league members are kept out
of the list of other players' creeps, so that they are never treated
as a threat, and the scouts' notes were written from that list alone.
A league member's miners left no trace: not as a digger at a source,
not as someone who worked in the room. Only their reservations and
owned rooms were seen. The rule "leave a league member's room to them"
had nothing to go on.

## What changed
- A look at a room now notes league members' creeps too: who was
  there, who has workers or claimers there (`seen`), and whose digger
  stands at which source. They still never count as a threat.
- For a room the owner named to claim, anyone's workers count against
  the claim only for 1,500 ticks, a league partner's included: the
  league's own fighters there must not hold up a room they gave us.

## What follows from it
- Outside the agreed rooms a room a league member mines is masked.
- Inside the agreed rooms a source a league member digs at is treated
  as shared, like any peaceful player's: only our part is counted, the
  room is not reserved by us, and a tenth of what we dig there is
  handed over. Watch W28S23 and W27S23, where Psyche mines.

## Test
`test/colony/Outposts.test.ts`, "a room a league member works, outside
the agreed rooms".
