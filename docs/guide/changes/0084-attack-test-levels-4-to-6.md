# 0084: Attacks on our rooms at levels 4 to 6, played ahead

**What changed.** A test and a report; the bot plays the same.

**Why.** The zone walls around our home drop on 2027-01-11 and level 8
players sit just outside. This is a one-off test of the defence code, not a
rehearsal mode in the bot.

**What was done.** `test/combat/Assault.test.ts` plays a level 8 neighbour's
attack on a room of ours at levels 4, 5 and 6 in the battle model. The
attacker uses the siege code's own squads and steering, with no boosts and
with each of the three boost tiers. The defender is what the bot fields at
that level: its towers, its rampart goal, and the defenders it would order.
168 wall fights and 18 raids on remote rooms were played.

**What it found.** The full tables are in
[attack-test-levels-4-6.md](../attack-test-levels-4-6.md). In short:

- Unboosted squads of up to seven creeps are turned away at every level.
- Any squad with the two higher boost tiers and one wall-breaker gets
  through every wall without a loss: a pair in 78 ticks at level 4, 221 at
  level 5 and 690 at level 6. Only safe mode stops it.
- A squad with the lowest boost tier gets through where the towers stand
  far from the wall. The bot orders no defenders there, and a later check
  showed that is right: none it can make would out-damage the healing.
- One unboosted ranged raider beats two of our guards in a remote room. The
  bot already knows: it sends none against such a raider and keeps the
  harvesters away.

The planning thread, which owns the defence code, took the list and built
the first fix from it: safe mode going on before a wall falls when
nothing can be killed. Three of the results are kept as tests, so the report is
known to be out of date when one of them changes.
