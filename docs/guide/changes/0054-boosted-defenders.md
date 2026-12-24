# Change 54: a room's own defenders are boosted under attack

Built ahead, for a room with labs (level 6) that is attacked. Not seen
live yet; see "Built ahead, not yet seen live" in `how-it-works.md`.

## Why

The force that took W24S27 was boosted: its wreckers dismantled three
times as fast as ours could have. A boosted ranged defender shoots up
to four times as hard for the same spawn time, which is the scarce
thing in a siege.

## What happens

While dangerous attackers are in or beside the room, `Defense` hands
its defenders to `DefenceBoosts.run` after giving them their orders:

- A defender is considered once, when new (at least 1,000 ticks to
  live, `DEFENDER_BOOST_MIN_LIFE`).
- For each kind of fighting part it gets the strongest compound the
  room holds enough of for all those parts: UH line for ATTACK, KO
  line for RANGED_ATTACK, LO line for HEAL, GO line for TOUGH
  (`DefenceBoosts.pick`). What other defenders already wait for is
  left to them. Nothing held: it goes without.
- It walks to the lab set aside for it and keeps striking on the way.
  The keeper stocks the lab; a keeper is ordered for this even during
  the attack.
- If it is not boosted within 80 ticks (`DEFENDER_BOOST_TICKS`) it
  goes without, and is not sent again.

A squad meant for another room is still refused boosts while its home
is under attack: `LabBoosts.ready(room)` stays false then, and only
the room's own defenders pass (`ready(room, true)`).

## Known limits

- Labs are not kept loaded with defence compounds in peace, so the
  first defender waits for the keeper's trip from storage.
- The battle model that sizes the defence does not yet count our own
  boosts; it will order as many defenders as before.
- Tested with labs dressed by hand (`test/labs/DefenceBoosts.test.ts`);
  no test plays a whole attack with boosts.
