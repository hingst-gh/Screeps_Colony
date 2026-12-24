# 0052 Siege: wearing the towers down from the border

**What changed.** A siege can now be fought as a war of attrition. When a
named room can neither be broken into nor drained by standing at its edge, the
bot can bounce a creep on the border to make the towers waste energy. As with
all siege code, nothing happens until you name a room with `besiege`.

**Why it works.** A creep left standing on an exit tile changes rooms every
tick without moving. It is under the towers only every other tick. Each tower
shot costs the defender 10 energy.

**What the numbers say.** The body is chosen from every mix of TOUGH, HEAL
and MOVE the spawn can afford, by what it drains per energy of ours:

- A bare scout loses: 50 energy for one 10-energy shot.
- TOUGH alone loses: 15 of ours for each shot it absorbs.
- A creep whose healing covers the fire wins: against one tower, 7 HEAL with
  a few MOVE costs about 2,000 and makes the defender spend about 6,000 over
  its life. That needs a room of level 6 (2,300 energy).
- TOUGH is the right body for a probe: 60 to 150 energy to learn whether the
  towers fire at the border, and how many.

**How it runs.**

1. A probe of TOUGH bounces first. If no tower fires in 8 passes, the bot
   stops and says so. It cost one probe.
2. If towers fire, up to two bouncers of the chosen body take over. One that
   is hurt below half steps off next door and heals.
3. Every 500 ticks the bot checks whether the towers still spend at least 300
   energy on it (else it stops), and whether going in or draining now works
   (then it changes to that).

`explain("Siege")` shows the count: "the towers have spent about N energy on
it, we M". `siegeplan("ROOM")` has a new line with the trade for that room.

**Our own room.** Our towers do not fall for this: they hold fire on a creep
near the edge unless the shot kills.

**How it was checked.** In the simulator, with the game's border rule added:
the probe finds one tower firing; the bouncer is never killed and the tower
spends over 3,000 energy in 2,500 ticks; a defender that holds fire costs us
one probe; a defender that stops firing ends it within one window.

**Found on the way.** With the game's border rule switched on, one older test
of the boosted squad fails: its creeps arrive in a different order and its own
stop rule sends it home, with no creep lost. Walking in as one block was already
listed as not built; this shows it matters for slow, boosted bodies. The border
rule is therefore on only in the bouncing tests for now.

**Starting values, not tested live.** 1.5 of theirs for 1 of ours, two
bouncers, 8 probe passes, a 500-tick window with a 300-energy minimum. The count
of what the towers spend is low when a volley is healed in the same tick.

**Next.** Cutting off the target's outposts, designed in section 15.2 of the
siege plan.
