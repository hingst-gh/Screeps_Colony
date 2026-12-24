# Change 36: fights are played ahead in a battle model

## Why

Drenin's direction for combat (2026-12-24): treat it like chess. Plan
our move and predict theirs, simulate the moves, use everything a creep
can do in one tick and creeps acting together, keep strategies as
playbooks and use the one that works, and search the size of the force,
since one pair may fail where two win.

Change 35 chose defenders by a rule of thumb. This change replaces the
rule with a played-out fight wherever the attackers' bodies are known.

## What changed

- `src/combat/BattleSim.ts`: a pure model of a fight. Units with real
  bodies (parts lost from the front, 100 hits each), ramparts, towers.
  One tick: both sides give all orders on the same state; damage and
  healing land together; a unit may move, shoot and heal in the same
  tick, but ATTACK gives way to healing and RANGED_ATTACK to ranged
  healing (the game's rule for actions in one tick); who stands on an
  own rampart is not hurt, the rampart is.
- `src/combat/Playbooks.ts`: ways to play a side.
  - `focus`: the one target a whole side should hit, the creep that
    dies soonest under everything in reach after its healing; nothing
    when no target would lose health.
  - `garrison` (ours): defenders go along the wall to the rampart
    nearest the attackers, close fighters first, and all fire with the
    towers at the focus target.
  - `enemy("siege" | "chase" | "kite" | "hold", retreatAt)`: the enemy
    by habit. Only "siege" is used so far, as the worst case.
- `src/combat/DefencePlan.ts`: tries every size of defence from none up
  to 4 and every mix of close-combat and ranged, plays each for up to
  150 ticks, and takes the smallest that kills the force before a
  rampart falls. Towers count at 75%.
- The Defense process uses it when it has seen the attackers themselves
  and the room has ramparts; the result is cached until the force, the
  wall or the towers change, and it is not run on a low CPU bucket.

## What the model said about the siege of 2026-12-23

Three 12-WORK wall-breakers, healers with 17, 6 and 6 HEAL, two ranged
creeps, against 300,000-hit ramparts at 1,300 energy:

| Tower distance to the attacked rampart | Smallest winning defence |
|---|---|
| 6 tiles | the tower alone |
| 12 tiles | 1 ranged defender |
| 20 tiles | 4 ranged defenders |

So where the tower stands matters more than the defenders, and ranged
defenders beat close-combat ones here because they reach the healers.
The model's enemy does not retreat to heal, so real fights will be
harder than this; the 75% tower margin is there for that.

## Limits and next steps

- The ground is a straight wall, not the room's real terrain.
- The enemy's habit is assumed, not yet learned. Next: record per
  player what their creeps do (hold, chase, kite, when they retreat)
  and play them by that record.
- Only one playbook of ours exists. Next: squads outside the wall
  (hybrid shoot-and-heal creeps against healer pairs), scored the same
  way, and one planner that gives a squad's orders for the tick.
- Playbooks that never win in the model or in the field are to be
  removed, not kept.

## Added the same day: the record of enemy habits

- `src/combat/Habits.ts` and the empire process **Habits**: every tick,
  for each fighting creep of a player who has attacked us that stands
  within 8 tiles of one of ours, it tallies what the creep did since the
  tick before: stood still, came closer, backed off while in reach, or
  ran while hurt (and at what health). Kept per player in
  `Memory.players[name].habit`; the tally is halved past 400 ticks so
  old habits fade.
- `explain("Habits")` reads the record back in words. Under 20 ticks
  seen, nothing is believed and the worst case is played.
- First use: the defence model plays the attackers with the retreat
  seen of them (they pull back at that health, heal and return), which
  makes them harder to kill than an enemy that stands and dies.
- Not yet used: hold, chase and kite. They are for fights outside the
  wall, which is the next piece.

## Added the same day: the garrison no longer waits for a sighting

Seen live at the end of the first safe mode: the attacking player gathered 3
wall-breakers and 7 healers just over the border, in a room where
nothing of ours stood, so the bot saw nothing and, with its walls at
the war goal, kept no defenders ready. Drenin spotted it by eye.

- At war, while safe mode is running out or cannot be used again yet,
  the garrison stands whatever the state of the walls. Finished walls
  only excuse it when safe mode is there to fall back on.
- Its size comes from the strongest force seen in this war, played in
  the battle model, and is never under 2 close-combat and 2 ranged
  (the model's answer for that 10-creep force: 2 + 2 wins in 39 to 51
  ticks at any tower distance from 11 to 15 tiles; close combat alone
  stalls at 15).
- Defenders wait for the full-size body when storage holds the energy;
  two had been made at 5 and 7 ATTACK from the energy at hand. A
  defender under 60% of full size is made up for with one more.
- Still open: a lookout on the hostile border, so that a gathering
  force is seen and not assumed.

## Added the same day: builders mend the rampart under attack

One WORK part mends 100 hits a tick; one of the enemy's takes down 50.
While an enemy force is here or next door, builders mend the most
damaged rampart first, whatever its goal, and once safe mode is over
6 builders are wanted (after defenders in the spawn's order).

## Added the same day: a colony under threat may still settle a refuge

Only a quiet colony could send settlers. Under siege that is backwards:
a second room is what the colony needs. Now any colony with a spawn of
the needed level sends settlers to a young colony, after its own
defenders and builders in the spawn's order. Choosing new rooms to
claim still needs a quiet parent. And creeps of a young colony under
attack fall back only to a colony that is quiet itself.
While the parent has an enemy force at its door, those settlers come
first in its spawn, before further defenders and builders. A settler
fills up at the parent's storage (when it holds 2,000 or more) before
it leaves, so the new controller reaches level 2, and its own safe
mode, sooner.

## Added the same day: boosts counted, and no wasted tower shots under safe mode

- The siege force was boosted (wall-breakers at 3 times, healers at 4
  times an ordinary part). `src/combat/Boosts.ts` counts every enemy
  part at its boosted worth, for the threat rating, the tower rule and
  the battle model. Before, the tower would have taken a 4-times healer
  for an ordinary one and fired at creeps that were healed in full.
  TOUGH boosts are not counted yet.
- Seen live: under safe mode the tower went from 970 to 360 energy
  firing at creeps that stepped in at the edge and healed outside.
  Now, under safe mode, it fires only when the creep would die before
  it can walk to the nearest edge.

## Added the same day: a new room's first energy goes to its controller

In a claimed room with no spawn and a level 1 controller, settlers now
upgrade before they build the spawn: 200 energy brings level 2 and a
safe mode, long before a 15,000-energy spawn stands. Seen live in the
refuge room, where the first loads went into the spawn site.

## What the first boosted assault showed (ticks 75749775 to 75749819)

The two boosted wall-breakers took 67,000 off one rampart in 9 ticks,
as computed. They stopped digging and backed away as soon as two full
close-combat defenders stood on the ramparts beside them, although we
could not have killed them. Their bot seems to keep wall-breakers off
tiles next to ATTACK parts. Posting close-combat defenders on the
ramparts nearest the wall-breakers, which the bot does, was enough to
stop the breach without a kill.

While an enemy force is here or next door, one hauler more than the
sources need is kept, so the tower and the extensions stay full.

## Added the same day: defenders stand in a breach

Wall-breakers cannot hurt creeps, and a creep on a tile blocks it. So
while the enemy in the room has no ATTACK parts and at most 10
RANGED_ATTACK parts, a tile of the rampart line whose rampart is gone
is still a post: a defender stands on it and closes the gap, and the
tower heals it. Against close fighters or many ranged parts an
unshielded tile is not held.

## Added the same day: the model no longer eats the fight's CPU

Seen live: processes skipped up to 5 ticks during the assault. The
model's result was cached by the attackers' health and the wall's
strength, which change every tick of a fight, so it was replayed again
and again. It is now played at most once in 50 ticks per room, and the
list of tiles defenders may not walk on is made once per wall plan
instead of on every path search.

## Added the same day: feeding the refuge, and watching all of the enemy

- A young colony without a spawn is fed from the parent's storage: a
  settler that stands empty and without work for 3 ticks walks back,
  fills up and returns. The refuge had three settlers idle beside a
  source one creep was digging.
- The miner sent to a young colony now comes before builders in the
  parent's spawn (and first of all while the parent is besieged).
- Habits now also watches healers and wall-breakers, not only creeps
  with ATTACK or RANGED_ATTACK: in the first siege the creeps that
  mattered had neither.

## Added the same day: defenders against wall-breakers even without a kill

With boosts counted, the model found no mix that kills the force, and
so the bot asked for no defenders at all. But the siege showed that
bodies matter without a kill: wall-breakers back away from a
close-combat defender on the next rampart, and a creep in a breach
closes it. So while wall-breakers are counted, at least one
close-combat defender per wall-breaker seen plus one (up to 4) is
wanted, with replacements in time.

## Follow-up: block and outlast (cheap plugs for breaches)

**Why.** Drenin pointed out during the siege of 2026-12-24 that a force
without ATTACK parts cannot hurt a creep, so a breach can be closed by
anything that stands in it, even a creep of one MOVE part, until the
attackers die of age. Since the earlier follow-up full defenders already
stood in breaches, but each of those costs up to 1,300 energy and is then
missing from the rampart beside the wall-breakers.

**What.** This is the first playbook that is not about damage:

- **When.** Enemy creeps in the room have no ATTACK and no RANGED_ATTACK
  parts at all, and a tile of the rampart line has no rampart.
- **What is made.** One creep of a single MOVE part per open tile (50
  energy, 3 ticks to make), at most `PLUGS_MAX` (6), ordered ahead of
  everything else.
- **How it moves.** Each plug walks behind the wall to the nearest gap no
  other plug is going to. A fighter keeps holding the gap until the plug
  stands beside it; then the fighter leaves for a rampart and the plug
  steps in during the same tick, so the tile is never empty.
- **Limit.** One ranged part in the room and plugs are no longer sent
  out: they wait by the spawn and fighters hold the gaps again (as long
  as the enemy has at most `GAP_HOLD_MAX_RANGED` ranged parts). Tougher
  plugs and a second row for that case are not built yet.

## Follow-up: ranged defenders behind the line; a stalled full-size wait

**Seen live (tick 75750227).** Two ranged defenders stood on ramparts ten
tiles from the fight, because every rampart near it was taken. And the
spawn waited for a full-size defender at 700 of 1,300 energy with a
hauler waiting behind it in the queue.

- **Ranged defenders.** When nothing in the room can hurt a creep and the
  free rampart is more than 3 tiles from the enemy, a ranged defender
  stands on a free tile behind the line within 3 tiles of the wall-breaker
  the others are already hurting.
- **Full-size wait.** A wish that is only worth making at full size
  (`fullOnly`) lets a hauler wish behind it go first once it has waited
  `FULL_SIZE_PATIENCE` (30) ticks, since that hauler may be what fills
  the extensions. Other wishes still wait, or they would spend the energy
  being saved.

**Also learned, not yet built.** We killed a boosted wall-breaker that
stood beside two close fighters, out of reach of its big healers. The
battle model had said no kill was possible because it gives every target
all the healing in the room. It should count only healers within reach of
the target; that is the opening a sortie rule would look for.

## Follow-up: the breach of tick 75750257, and enemies inside the wall

**What happened.** The plug swap of the "block and outlast" change
released the fighter on the gap at 37,21 when a plug stood beside it. The
wall-breaker next to that gap moved into the tile in the same tick and
won it from the plug. One boosted wall-breaker and two big healers came
in and started on the tower's rampart. The go-live thread closed the gap
behind them by console and put every fighter on one target at a time;
all three died within about 90 ticks, cut off from the healers outside.

**Rules that follow.**

- A fighter on a gap is never released while an enemy stands next to the
  gap. The plug waits right behind it. A plug takes over only a gap that
  is empty or has no enemy beside it. (The engine does favour an exact
  exchange of tiles between two creeps over an outsider stepping in; a
  trade of that kind, for a fighter about to die of age, is not built.)
- A fighter standing on a gap with an enemy within 2 tiles stays there
  whatever else happens, and strikes what stands beside it.
- When enemies that cannot hurt a creep are behind the line, every
  fighter that is not holding a pressed gap goes for one of them: the
  one that heals most, then the most hurt. Each walks on a fresh path to
  a free tile within reach, and stays behind the wall.
- A wall plan that does not close has no "inside": the rule above and
  the walking limit are then switched off instead of misfiring.

## Follow-up: the exact trade, plugs that stay, and loose energy under siege

- **Exact trade.** Two of our creeps that move into each other's tile in
  the same tick always succeed together or not at all, and the game
  settles such an exchange ahead of an outsider's move. So a gap can be
  handed over with an enemy beside it. A close fighter takes over a gap
  that a plug holds with an enemy next to it (so it can strike from
  there), and the plug waits behind. When that fighter has 3 ticks left
  to live, the plug trades back in. A fighter with under 50 ticks left
  does not take a gap over.
- **Plugs stay.** A plug standing in a gap stays there when something
  armed arrives. Before, it walked to the spawn and opened the gap.
- **Loose energy.** Drenin saw haulers and builders in the defenders' way
  and named the cause: they went for energy on the ground without looking
  at the siege. While an enemy force is here or next door, piles,
  tombstones and ruins within 5 tiles of an enemy or 2 tiles of the
  rampart line are left alone by haulers and workers, and errands for
  them already under way are called off. Storage and containers serve.

## Follow-up: creeps without orders; ranged defenders and close fighters

- A creep of the colony that can fight, or was made as a plug, but
  carries a role no process directs (left over from a console action) is
  taken back as a defender at the start of every Defense run.
- A ranged defender standing off a rampart with an enemy close fighter
  within 2 tiles steps back toward the tower and keeps shooting.

## Follow-up: the lull

Drenin pointed at the energy the attackers left on the ground. With no
enemy in the room, the siege rule about loose energy does not apply:
everything is collected, the piles by the wall included. And rampart
sites for fallen ramparts are placed again as soon as no enemy is in the
room, even while a force waits next door (before, not until the threat
had passed altogether).

## Follow-up: broken ramparts before standing ones

Drenin: rebuilding a rampart that is gone comes before bolstering those
that stand. Before, under siege a builder always found some rampart to
mend and never reached the sites. Now, with no enemy in the room, a
builder's first wall job is the nearest rampart site; after that the
weakest rampart, which is the new one. And under siege the wall planner
places the site for every hole at once instead of waiting for the first
new rampart to pass 2,000 hits. With an enemy in the room the most
damaged rampart still comes first.

## Follow-up: a ranged body that can kite

Drenin: against close fighters range is the play, and kiting lets us pick
off healers. The ranged defender was 2 RANGED_ATTACK per MOVE, which is
fine on a rampart but too slow off the roads to step back from a close
fighter. It is now one MOVE per RANGED_ATTACK (6 and 6 at 1,300 capacity,
1,200 energy). Also fixed: the cost table used to price RANGED_ATTACK,
HEAL and TOUGH at nothing, so the spawn could think a ranged body was
affordable when it was not.

## Follow-up: lookouts at war

Drenin: "We should be scouting more as there are more melee siege on the
way." A room is only seen while one of our creeps is in it, and scouts
were kept out of rooms an enemy holds, so each wave was seen only once it
crossed the border. At war the Scout process now keeps a lookout of one
MOVE part (50 energy) just inside each neighbouring room that the enemy
has reserved, works in, or was seen keeping fighting creeps in (at most
2 rooms, never a room they own, which has towers). It notes what it sees
every tick, which is what the Defense process reads as "next door". It
steps back over the border when an armed creep comes within 5 tiles, and
one that is lost is replaced after 100 ticks.

Not built yet: more than one lookout per room, rooms further out than
next door, and an estimate of when a sighted force arrives.

## Follow-up: an energy floor under siege

Seen live: storage fell from 3,650 to 0 in about 130 ticks while six
builders mended ramparts, and the spawn had a full-size defender waiting
for energy. Under siege, with storage below 2,000 (`SIEGE_STORAGE_FLOOR`),
workers no longer draw from storage, and only 2 builders are wanted
instead of 6. What is left goes to the tower and the extensions. In a
lull builders also raise the line evenly: ramparts within 20,000 hits of
each other count as equal and each builder takes the nearest, where
before they all raised the same one.

## Follow-up: lookout first; no new defenders on an empty stock

- The lookout wish now comes ahead of defenders. It costs 50 energy and
  3 ticks, and what it sees decides which defenders are worth making;
  queued behind them with an empty storage it was not made at all.
- With no enemy in the room, storage below 2,000 and at least one
  defender alive, no further defenders are made or replaced. Live, six
  stood in an empty room while storage sat at 271 and the tower had
  dealt with lone attackers by itself. Orders resume when an enemy
  enters or the stock recovers.

## Follow-up: the kill of the tick

Drenin: opportunistic killing of healers would have paid off; range lets
us pick them off. Until now each defender chose its own target (ranged:
whatever the others hurt, else the biggest healer; close: the
wall-breaker beside it) and the tower chose its own, so damage was often
spread and healed away.

Each tick Defense now works out, for every enemy in the room, what
everything within reach of it does together (towers with energy by their
range, ranged defenders within 3 tiles, close fighters beside it) against
all the healing that can reach it, boosts counted. If that is positive
for any, the one that dies soonest is the mark. Every defender that can
reach the mark fires on it and the towers join in, ahead of every other
choice. `explain("Defense <room>")` names the mark. A healer that has
strayed from the other healers, or a creep the healers have left, is
found this way without a special rule.

Not built yet: moving defenders to bring a mark into reach (kiting out
to a healer), and counting an enemy's remaining life.

## Follow-up: builders follow the energy, not the threat

Drenin saw six builders and three settlers standing empty with storage
at 0. The siege rule asked for builders by the threat alone, and the
low-storage rule of 2 only stopped new ones.

- The number of builders is now capped by the stock: one, plus one for
  every 2,000 energy in storage (`BUILDER_PER_STORED`). This holds in
  peace, at war and under siege.
- When there are more builders than that and storage is under 500
  (`RECYCLE_BUILDERS_BELOW`), an empty builder walks to the spawn and is
  taken apart, the one with the least life left first, one at a time.
  That returns part of its cost and clears the space behind the wall.
- With no enemy in the room, defenders are only made at full size. The
  one and two part ranged defenders made from the last energy were a
  waste. With an enemy inside, whatever can be afforded is still made.

Not done yet: sending surplus builders to a young colony instead of
taking them apart, and sizing settlers by the parent's income.

## Follow-up: settlers that stood still, and settlers a besieged parent cannot afford

- A pioneer of a colony that stands in another room without a task now
  walks to its colony at once. Before, work was only handed out inside
  the room, so a settler made while the parent's storage was empty (no
  "fill up first" task) stood by the parent's spawn. Not while the
  colony is under attack and its creeps have fallen back.
- A parent under siege with less than 2,000 in storage sends no
  settlers or miners to a young colony that already has its own spawn.
