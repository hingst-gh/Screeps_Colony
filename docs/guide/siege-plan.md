# Siege plan

Status: **being built in stages.** Section 11 says what exists. Nothing
that sends creeps exists yet. The plan is corrected as we learn. The
numbers marked "starting value" are meant to be tuned.

It comes from one fight: on 2026-12-24 our home room was besieged by a
boosted force and held for about 1,100 ticks. This document turns what
that attacker did well, what it did badly, and what we did to stop it,
into a plan for the day the colony has to break a wall itself.

**Limits that do not change:**

- The bot never starts a siege by itself. A siege needs a target the
  owner has approved by name (an empty list by default).
- Allies and league members can never be on that list. The code that
  reads the list must check the ally list first.
- A siege never gets in the way of the rooms' normal work (see "A siege
  runs on what is spare" below).
- The same knowledge is used for defence at once (section 12). That
  part does not wait for the siege to be built.

### A siege runs on what is spare

The owner's rule: a siege must not interfere with normal room work or
with the best economic output. In practice:

- **Energy income is never touched.** Miners, haulers, upgraders,
  builders and defenders are made first, always. Siege creeps use only
  spawn time that would otherwise stand idle, and only energy above
  what the economy and the defence reserve need.
- **Other production may be delayed a little.** Labs, the factory and
  mineral work may wait for a siege (boosting a squad, making its
  compounds), but only by a small, fixed number of ticks: **at most 50
  ticks in any 1,500** per room (starting value, to be tuned as we
  learn). Past that, the siege waits, not the production.
- **A siege that cannot be fed from spare capacity does not start.**
  If the squad cannot be gathered in time from idle spawn ticks
  (section 4, step 5), the answer is more rooms or a smaller target,
  not taking spawn time from the economy.
- **A relief wave that cannot be made from spare capacity ends the
  siege** at the end of the current wave.

### What a siege is for

Each approved target carries a goal, and the goal says where the siege
stops (section 5, state 7).

| Goal | Stops when | Notes |
|---|---|---|
| Remove a threat | The room can no longer make or send fighters: towers and spawns gone | Nothing more is destroyed than that. |
| Clear a room we mean to claim | The room is empty of the other player's working structures and its controller is free | Roads, containers and anything else we can use are left standing. See below. |
| Break outposts | The player's creeps and containers in the outpost room are gone | Usually no walls or towers: a small squad, no boosts. |
| Help an ally on a target they named | The ally's stated aim is met, or the ally calls it off | Section 10. |

Clearing a room to claim it has an extra step. Breaking the buildings
does not free the controller. It falls only when its timer runs out,
which takes tens of thousands of ticks at higher levels. CLAIM creeps
shorten it by 300 ticks a CLAIM part per use, once every 1,000 ticks.
So the plan is: break towers and spawns, keep a small guard in the room
so nothing is rebuilt, attack the controller every 1,000 ticks, and
claim when it is free.

The first target of this kind is likely to come up before the colony
can carry out this plan alone. Until the colony reaches the levels in
section 3, such a target is reported to the owner as "not ready, and
this is what is missing", not attempted.

Game numbers were checked on 2026-12-24 against the public game source
(`screeps/common` `lib/constants.js`, and `screeps/engine`
`src/processor/intents/`). Re-check them before building: the rules do
change.

---

## 1. What the siege against us taught

| The attacker | Result |
|---|---|
| Brought boosted wreckers (25 WORK, 3,750 hits a tick each) and strong boosted healers | Broke four ramparts in about 500 ticks. This part worked. |
| Brought nothing in the first wave that could hurt a creep | We stood 50-energy creeps in the broken wall tiles and the wreckers could not pass. |
| Let its healers follow whichever creep was hurt and moving | A decoy pulled the healers away; the wreckers that got inside died unhealed. |
| Sent the close fighters later, one at a time, without healers | Each one was killed alone, mostly by the tower. |
| Never changed its plan when the first one failed | Hit the same wall stretch from the same side to the end. |
| Had no relief timed to the first wave | Pressure dropped between waves; we rebuilt the ramparts. |

The lesson in one sentence: **the force was big enough, but it arrived
in pieces and did not react.** So this plan has three pillars: enough
force with a margin (section 4), one group that goes in together
(section 5), and decisions that follow what the defender does (sections
6 and 7).

---

## 2. The rules that decide a siege

| Rule | Number | What it means for the plan |
|---|---|---|
| Tower damage | 600 at 5 tiles or nearer, falling evenly to 150 at 20 tiles or more. That is 30 less for each tile past 5. | Where we attack matters as much as with what. A wall 15 tiles from the towers takes half the healing of one 5 tiles away. |
| Towers per room level | 1 at level 3, 2 at level 5, 3 at level 7, 6 at level 8 | Level 8 is a different class of target. |
| Tower energy | Holds 1,000, a shot costs 10: 100 shots a fill | Towers can be emptied if the defender's storage is low or its haulers are stopped. |
| Tower repair | 800 at close range, falling the same way to 200 | Repair is subtracted from our wall damage. |
| Healing | 12 a HEAL part next to the target, 4 from up to 3 tiles away | Only healers in reach count. A healer two tiles back is worth one third. |
| Wall damage | WORK 50 a part (dismantle), ATTACK 30, RANGED_ATTACK 10 | Wreckers break walls three to five times faster for the energy. |
| Creep damage | ATTACK 30 a part, RANGED_ATTACK 10 at up to 3 tiles. Mass attack: 10, 4, 1 a part at 1, 2, 3 tiles, to everything in reach. | WORK cannot hurt creeps at all. |
| Ramparts | A creep on its own rampart takes no damage; the rampart does. Mass attack skips it. A close attack on a creep standing on a rampart draws no hit back. | Defenders on ramparts can only be removed by breaking the rampart under them. |
| Hitting back | A creep with ATTACK parts that is attacked hand to hand hits back for its full attack | Our close fighters lose health when they attack theirs. |
| Rampart strength limit | 300 thousand at level 2, 1 million at 3, 3 million at 4, 10 million at 5, 30 million at 6, 100 million at 7, 300 million at 8 | The limit says what is possible; scouting says what is there. |
| Creep life | 1,500 ticks (600 with CLAIM parts). Boosts are lost when the creep dies. | Every wave has a clock. Travel time comes out of it. |
| Spawning | 3 ticks a body part: 150 ticks for a 50 part creep | One spawn needs 900 ticks to make six big creeps, so the first is old before the last is born. |
| Boosts | 2, 3 or 4 times a part's effect by tier. TOUGH cuts damage taken to 70%, 50% or 30%. Costs 30 compound and 20 energy a part. | See section 3. |
| Taking a boost back | A lab returns 15 of the 30 compound a part | Survivors should walk home before they die of age. |
| Safe mode | Lasts 20,000 ticks, then cannot be used again for 50,000 ticks from when it started. Costs one stored charge. Cannot be started while the controller is "upgrade blocked", or when its downgrade timer is far below half. | The defender's strongest answer. Section 6 plans around it. |
| Blocking safe mode | A CLAIM creep next to the controller that uses "attack controller" blocks upgrading, and with it safe mode, for 1,000 ticks. It can be done once per 1,000 ticks. | Only possible when the controller can be reached. |
| Labs | 3 at level 6, 6 at level 7, 10 at level 8 | Decides how many kinds of boost one room can hand out. |
| Spawn energy | 2,300 at level 6, 5,600 at level 7, 12,900 at level 8 | Decides the biggest body. |

Two things the engine does that a plan must not forget:

- All orders of a tick are given on the state at its start, and damage
  and healing land together. So healing has to be aimed at the creep
  that **will** be hit, not the one that was.
- A creep can move, shoot at range and heal in the same tick, but it
  cannot dismantle or attack hand to hand and heal in the same tick.
  Wreckers need someone else's healing.

---

## 3. Two versions

### 3a. Without boosts

No labs needed. Works from level 6, but is only strong from level 7.

| | Level 6 (2,300 energy) | Level 7 (5,600) | Level 8 (12,900) |
|---|---|---|---|
| Healer | 7 HEAL, 7 MOVE. Heals 84. Costs 2,100. | 18 HEAL, 18 MOVE. Heals 216. Costs 5,400. | 25 HEAL, 25 MOVE. Heals 300. Costs 7,500. |
| Wrecker | 15 WORK, 15 MOVE. 750 a tick. Costs 2,250. | 25 WORK, 25 MOVE. 1,250 a tick. Costs 3,750. | Same as level 7. |
| Ranged fighter | 9 RANGED, 2 HEAL, 9 MOVE (about 2,300). 90 a tick. | 20 RANGED, 5 HEAL, 25 MOVE. 200 a tick, heals itself 60. Costs 5,500. | Same as level 7. |
| Healing one front creep can get (3 healers next to it, 2 more at range) | about 310 | about 790 | about 1,100 |
| Tower damage it can stand in, after the margin of section 4 | about 250 | about 630 | about 880 |

What that can beat:

- **Level 6 force:** a room with no tower, a room whose tower is empty,
  or a wall at least 17 tiles from a single tower. In practice: young
  rooms, outposts, and rooms already drained.
- **Level 7 force:** one tower at any range; two towers when the wall is
  15 or more tiles from both.
- **Level 8 force:** two towers at 11 tiles or more; three towers at 16
  tiles or more.
- **Never without boosts:** a level 8 room with its six towers fed
  (900 at the far edge of the room, 3,600 at close range), or any room
  with walls above about 3 million where the defender keeps repairing.
  Three level 7 wreckers remove 3,750 a tick, which is 2 to 4
  million per wave after travel time.

The honest summary: **without boosts we can take rooms up to about
level 6, and stronger rooms only after their towers are empty.** So the
non-boosted version leans on draining (section 6).

### 3b. With boosts

Needs labs, a terminal to buy or move compounds, and a stock built up
before the first creep is made. Three tiers, each a longer chain of lab
reactions.

| Tier | Effect | Compounds (heal, dismantle, ranged, tough, move) | Realistic from |
|---|---|---|---|
| 1 | 2 times, TOUGH to 70% | LO, ZH, KO, GO, ZO | Level 6. One reaction from base minerals. With 3 labs, three kinds of boost and no reactions running meanwhile. |
| 2 | 3 times, TOUGH to 50% | LHO2, ZH2O, KHO2, GHO2, ZHO2 | Level 7 (6 labs). |
| 3 | 4 times, TOUGH to 30% | XLHO2, XZH2O, XKHO2, XGHO2, XZHO2 | Level 8 (10 labs, 3 spawns), or bought on the market. |

Reference bodies at level 8, tier 3. The move boost lets 10 MOVE parts
carry 40 others at full speed on plains.

| Creep | Body | Energy | Does | Compounds |
|---|---|---|---|---|
| Wrecker | 10 TOUGH, 30 WORK, 10 MOVE | 3,600 | 6,000 wall damage a tick | 300 tough, 900 dismantle, 300 move |
| Healer | 10 TOUGH, 30 HEAL, 10 MOVE | 8,100 | heals 1,440 next to it, 480 at range | 300 tough, 900 heal, 300 move |
| Ranged fighter | 10 TOUGH, 20 RANGED, 10 HEAL, 10 MOVE | 6,100 | 800 damage a tick, heals itself 480 | 300 tough, 600 ranged, 300 heal, 300 move |

Each of these also costs 1,000 energy at the labs.

Why TOUGH matters most: ten tier 3 TOUGH parts turn 3,333 damage into
1,000. Six towers at close range do 3,600 a tick. A creep with those
parts loses about 1,270, and one healer next to it gives 1,440. **One
boosted pair can stand where twelve unboosted healers could not.**

What it can beat:

- **Tier 1 from level 6:** roughly doubles the non-boosted table. Two or
  three towers at middle range.
- **Tier 2 from level 7:** a level 7 room (three towers) at its wall.
- **Tier 3 from level 8:** a level 8 room, if the walls can be broken in
  time. Three boosted wreckers remove 18,000 a tick: 10 million in under
  600 ticks, 100 million in about 5,600 ticks (five waves), 300 million
  in about 17,000 ticks. Against the strongest walls the answer is to
  find the weakest rampart, not to bring more wreckers, since only three
  creeps fit next to one wall tile.

What it costs before the first step: a squad of two wreckers, three
healers and two ranged fighters uses about 2,100 tough, 1,800 dismantle,
3,300 heal, 1,200 ranged and 2,100 move compound, plus 43,700 energy for
bodies and 7,000 at the labs. The slowest tier 3 compounds take 150 to
160 ticks for every 5 units made, so that stock is weeks of lab work or
a market purchase. **The stock for the first wave and for one relief
wave must be in the terminal before the siege is declared.**

---

## 4. Enough force, then a margin, then a reserve

Sizing is done at one place: **the tile where our front creep will
stand.** Everything is worked out for that tile, from scouting.

**Step 1: what hits that tile each tick.**

    damage = sum over towers of tower damage at that range
           + 30 x enemy ATTACK parts that can reach it (times their boost)
           + 10 x enemy RANGED parts within 3 tiles (times their boost)

    damage taken = damage x our TOUGH factor (1 without boosts)

Assume every tower fires at the same creep. Assume defenders we have not
seen exist: add the largest defender the room's spawn energy could make,
once per spawn.

**Step 2: healing that reaches it.** Count only healers that will stand
next to the front creep at 12 a part, and those within 3 tiles at 4 a
part. No more than three healers fit next to a creep at a wall in most
terrain; count the real free tiles from the scouting map.

**Step 3: the margin.** Three conditions, all required:

1. Healing in reach is at least **1.25 times** the damage taken
   (starting value).
2. With any **one healer removed**, healing still at least equals the
   damage taken. The defender will try to kill or pull away one healer.
3. Every front creep can take **two full ticks** of the damage with no
   healing at all, because healing sometimes goes to the wrong creep.

**Step 4: breaking speed.**

    net wall damage = our wreckers' damage on the tile - the defender's repair
    ticks to break  = wall strength / net wall damage

If net wall damage is zero or less, the plan is off. If the ticks to
break are more than **60% of a wave's working time** (starting value),
plan the number of waves it takes and check that the stock covers them
all, or pick another wall.

**Step 5: working time.**

    working time = 1,500 - age at departure - travel ticks - 50

Age at departure is the trap. One spawn makes a 50 part creep in 150
ticks, so in a squad of six the first-born has lost 750 ticks before
the last is ready. Rules:

- Spawn a squad from as many spawns as the colony has (several rooms if
  need be), healers and wreckers last.
- An unboosted creep waiting for the others is renewed at the spawn. A
  boosted one cannot be: renewing removes boosts. So boost last, right
  before leaving.
- If the squad cannot gather with at least 1,000 ticks of working time
  left for everyone, it is too big for the colony that makes it.

**Step 6: the reserve.** Two kinds, both planned before leaving:

- **Standby:** one spare healer, and one spare of whichever role the
  plan cannot work without, waiting in the next room. They take the
  place of a loss within about 50 ticks. A front that loses a creep and
  has no spare withdraws (section 6).
- **Relief wave:** a full second squad, timed to arrive when the first
  has about **150 ticks of life left** (starting value), so the two
  overlap and the defender never gets a quiet stretch to rebuild.

      relief leaves home at = first wave's arrival + its working time
                              - 150 - relief's travel ticks

  Spawning and boosting the relief wave therefore starts while the
  first is still fighting. The old wave walks home in the overlap, has
  its boosts taken back at a lab (half the compound returns), and is
  recycled at a spawn.

**Step 7: the budget.** The budget is what is spare, as set out under
"A siege runs on what is spare": idle spawn time, energy above what the
economy and the defence reserve need, and compounds above the stock
kept for boosted defenders. Before leaving, the plan states that
amount. When it is spent, the siege ends, whatever state the wall is
in.

The check the bot runs before it commits is the battle model
(`src/combat/BattleSim.ts`) played with the scouted room, at the
defender's best play. Section 11 says what the model still lacks for
that.

---

## 5. Order of battle

One state at a time. Each state has a way forward and a way back.

| State | What happens | Go forward when | Go back when |
|---|---|---|---|
| 1. Scout | An unarmed scout maps walls, towers, tower energy, storage, spawns, defenders, the controller's safe mode charges and cooldown, and the approach rooms. Kept up to date until the end. | The picture is under 500 ticks old and complete | - |
| 2. Decide | Sizing of section 4. Pick version, squad, entry (section 7), budget, number of waves. | All margins hold in the battle model, the stock is in hand, the target is on the approved list | Any margin fails: no siege, report why |
| 3. Gather | Spawn, boost last, meet in the room before the target, out of sight of its walls. | Everyone present with enough life left | Someone is late beyond the life limit: recycle and start over |
| 4. Approach | Enter as one block: healers inside the block, tough creeps toward the towers. Stop at the chosen wall. | In place, healing holding | Damage above plan on the way in: back to the edge |
| 5. Drain (when planned) | Stand at the room's edge where towers do least, soak fire, heal, step out when healing falls behind. | Towers silent, or firing only now and then | Towers keep firing after their storage should be empty: the picture is wrong, re-scout |
| 6. Breach | Wreckers on the wall tile, healers behind, ranged fighters shooting whatever steps into the gap. | A gap at least **two tiles wide** is open | Section 6 table |
| 7. Inside | Go in as the same block. Targets in order: towers, spawns, then whatever the owner's goal for this siege names. Stop when that goal is met. | Goal met | Cut off, or healing behind |
| 8. Hold and relieve | Relief wave takes over in the overlap. Old wave goes home to give its boosts back. | - | Budget spent |
| 9. Withdraw | Everyone leaves by the planned route together. The slowest sets the pace. The scout stays and reports. | - | - |

Rules that hold in every state:

- **Nobody acts alone.** The block moves at the speed of its slowest
  creep. A creep that cannot keep up is a reason to stop, not to leave
  it.
- **Healers heal the creep that will be hit.** That is the one nearest
  the towers, unless the defender has shown another habit.
- **Healers do not follow a hurt creep that runs.** A creep that leaves
  the block heals itself or dies. This is the decoy we used.
- **Heal before the hit, above all with boosts.** One unhealed hit
  strips a boosted creep's TOUGH parts, and from then on it takes more
  than three times the damage. Found by playing it (change 43).
- **Nobody stands apart.** The defender fires at the creep with fewest
  healers next to it. Ranged fighters stand on the tile behind the
  healers that touches most of them.
- **Every wave can hurt creeps.** Each squad has at least one ranged
  fighter from the first tick. This is the cheap-blocker trick we used.

---

## 6. Reacting: when the defender does this, do that

Each row is a thing the defender can do, how the bot can tell from what
it sees, and the answer. The "how to tell" column is written so it can
be counted tick by tick, the way `src/combat/Habits.ts` already counts
enemy behaviour.

| The defender | How to tell | Answer |
|---|---|---|
| Stands cheap creeps in the broken wall | Creeps of 1 to 3 parts on wall tiles, new ones appearing as old ones die | Ranged fighters shoot them (they die in one tick). If they are replaced faster than they die, mass attack from the tile next to the gap. |
| Swaps two defenders through a gap | Two creeps trade tiles in one tick | Shoot the tile, not the creep: split fire so both tiles are hit each tick. |
| Shuts the gap behind creeps that went in | A defender or new rampart appears on the gap tile once we are through | Do not go through a one-tile gap. Open two tiles first, and leave one wrecker standing in the gap. |
| Sends a hurt creep running as a decoy | A damaged enemy moves away from the fight; nothing gained by killing it | Ignore it. Healers stay. Ranged fighters shoot it only when it is in reach from where they stand. |
| Puts every tower and defender on one of ours | One creep takes all the damage, tick after tick | Expected, and planned for. Swap that creep with the one behind it when it drops under half health. Healers heal it ahead of the hit. |
| Switches towers to a healer | A healer starts taking the tower damage | Healers heal each other in a ring; the standby healer comes forward. If the "one healer removed" margin is gone: step back to the edge. |
| Towers go quiet | No tower shot for 20 ticks while we are in reach | Either empty or saving energy for a kill. Check tower energy by scout. Go on if empty; if not, keep the margin as though they fire. |
| Repairs the wall faster than we break it | The wall's strength stops falling | Check net wall damage. Kill the repairers if ranged fighters reach them, else switch wall (section 7), else stop. |
| Starts safe mode | The controller shows safe mode | Leave at once: nothing can be damaged for 20,000 ticks. Scout stays. Record when it ends and when the cooldown ends. The defender has spent a charge; the window where no safe mode is possible runs from the end of this one for 30,000 ticks. |
| Has safe mode ready and a controller we can reach | Charges above zero, no cooldown, open path to the controller | Bring a CLAIM creep with the first wave to block safe mode, and again every 1,000 ticks. It lives 600 ticks, so each use is a new creep. |
| Has safe mode ready and a walled controller | Same, no path | Expect safe mode at the first breach. Either accept a two-part siege (make them spend the charge cheaply, come back in the window), or do not start. |
| Comes out to fight | Defenders leave their ramparts | Good for us. Fall back two tiles so they are off the ramparts and far from the towers, then all fire on one. |
| Shoots from ramparts | Ranged defenders on ramparts next to the breach | They cannot be hurt. Out-heal them (they are in the damage sum), or break the rampart they stand on. |
| Waits behind the wall for us to age out | No reaction, repairs only | This is where the relief wave wins: overlap, so the wall never recovers. |
| Calls help | Armed creeps of the defender or another player in the approach rooms | The scout in the approach rooms sees them first. If they would arrive before the breach and the margin does not cover them: withdraw. |
| Attacks our home while we are away | Threat at home | Home comes first. The siege ends and the squad returns. The defence reserve was never spent, so home holds until then. |
| Rebuilds between waves | Wall strength back up when the next wave arrives | The waves were too far apart. Shorten the gap or end the siege. |

**The stop rule.** The squad withdraws, in order, when any of these
holds:

1. Healing in reach is below damage taken for **3 ticks** in a row
   (starting value).
2. A healer is lost and no standby is within 50 ticks.
3. Net wall damage is zero or less for 50 ticks and no other wall is
   worth switching to.
4. The budget is spent.
5. Safe mode starts.
6. Home is under attack.
7. The owner takes the target off the list.

A withdrawal is not a loss. Creeps that come home give back half their
compounds and part of their energy; creeps fed in one at a time, as was
done to us, give back nothing.

---

## 7. Routing: which way in, and when to change

### Choosing the entry

For every rampart or wall tile that can be reached from outside, score:

| What | Why |
|---|---|
| Tower damage on the tile in front of it | The biggest cost. Sum over all towers by range. |
| Wall strength | Time to break. |
| Free tiles in front (up to 3 for wreckers, plus tiles behind them for healers) | Sets both breaking speed and healing in reach. Swamp and walls outside cut this down. |
| Tower damage on the tiles the healers will stand on | Healers must be safer than the front. |
| Tower damage along the way from the room's edge to the tile | Paid once per trip, and again on every withdrawal. |
| What is behind it | A wall with a tower, spawn or the storage a few tiles behind is worth more than one in front of empty ground. |
| Steps from the defender's spawn to the inside of that wall | How fast blockers and defenders arrive. |
| A neighbouring tile of about the same strength | Needed for the two-tile gap. |

    cost of an entry = ticks to break it x damage taken per tick there
                       + damage taken on the way in

The entry with the lowest cost that passes every margin of section 4 is
the first choice. **The second best is always kept as the alternative**,
and it should lie on another side of the room when one exists, so that
the defender's blockers and repairers have to walk.

The path between rooms is chosen the same way: avoid rooms owned by
players who are not friendly, avoid allies' corridors being blocked,
and keep a way home that does not pass the target's towers.

### Changing the entry

The first plan will be wrong somewhere. Every 25 ticks (starting value)
the bot works out again, from what it sees now:

    ticks left here   = wall strength now / net wall damage now
    ticks at the other = its wall strength / expected net wall damage
                         + ticks to walk there

Switch when the other entry is quicker by a clear step: **ticks at the
other under 70% of ticks left here** (starting value). The step stops
the squad from walking back and forth. Also switch at once when:

- net wall damage here is zero or less for 50 ticks;
- the defender has stacked its defenders and repairers here and the
  other entry is now nearly unguarded;
- the tiles in front have been blocked or made unsafe.

### Two entries at once

With two squads, or a squad big enough to split and keep every margin
in both halves, threaten two entries on different sides. The defender's
repairers and blockers can only be in one place. The weaker half only
has to be a real threat, not to break through: when the defender moves
to it, the stronger half breaks. If neither half would pass the margins
alone, do not split.

---

## 8. Nukes weighed against creeps

A nuker exists only at level 8. What one launch does and costs:

| | |
|---|---|
| Cost | 300,000 energy and 5,000 ghodium |
| Reach | 10 rooms |
| Delay | Lands 50,000 ticks after launch. The defender sees it coming the whole time. |
| Reload | The nuker can fire again after 100,000 ticks |
| Damage | 10 million on the tile it hits, 5 million on each of the 24 tiles around it. A rampart takes the damage first; what is left over hits the building under it. |
| On landing | Every creep in the room dies, ours included. Building sites and dropped energy vanish. Spawns lose the creep they are making. |
| Safe mode | A running safe mode ends, and none can be started for 200 ticks. But the waiting time after a safe mode is wiped too, so after those 200 ticks the defender can start a new one if a charge is left. |
| Not allowed | A nuker inside a novice or respawn area cannot launch, and a nuke aimed at a room inside one is removed without landing. Our home zone is a respawn area until 2027-01-11, so until then nukes are no option for us or against us. |

**The comparison.** One boosted wave (section 3b) costs about 50,000
energy plus compounds and removes 10 to 18 million from one wall tile.
One nuke costs six times the energy, plus ghodium, and removes 10
million from one tile. **For opening one wall tile, creeps are much
cheaper**, and they do it today instead of in 50,000 ticks.

A nuke is worth it for what creeps cannot do:

| Use a nuke when | Why |
|---|---|
| Towers, spawns or labs stand under ramparts weaker than 5 million (10 million at the centre) | The nuke destroys them outright, with no creep ever standing in tower fire. One nuke on a tight cluster can remove several towers. |
| The tower damage at every entry is more than even a boosted squad's margins allow | Removing two or three towers first makes the siege possible at all. |
| Safe mode is the defender's answer and the controller is walled in | The landing ends safe mode and blocks it for 200 ticks. A squad waiting in the next room has that long to reach the controller with a CLAIM creep and keep it blocked. |
| The defender's fighters and power creep are the problem, not the walls | Everything alive in the room dies at landing. A power creep killed this way cannot return for 8 hours. |
| Several nukes can land on one tile in the same tick | Each adds 10 million. Two rooms, or a league member's nuker, double it. |

And it is not worth it when:

- the defender has spare energy. Raising one rampart by 10 million
  costs the defender 100,000 energy, a third of what the nuke cost us,
  and they have 50,000 ticks to do it;
- the room is level 6 or lower: creeps do the job for less;
- the energy and ghodium are not spare by the rule at the top.

**The rule for the bot:** work out the cost of the creeps-only plan and
of the plan with a nuke, each as energy plus the market value of the
compounds and ghodium, and each with its chance of ending in a breach
from the battle model. Take the cheaper per expected success. A plan
that only works with a nuke is reported to the owner with both numbers,
because the launch cannot be taken back.

**Timing with a squad.** The squad waits in the next room and steps in
on the tick after landing: towers that survived are still there, but
every defender is dead, no spawn has a creep half made, and safe mode
is blocked for 200 ticks. The first wave must never be inside the room
at landing. Nor may allied creeps: a launch at a room where league
members fight is agreed with them first.

---

## 9. Power creeps

No public best-practice list was used here. What follows is worked out
from the game's rules, and should be corrected by what is seen in real
fights.

Two rules decide everything:

- **Powers work only in a room where power is switched on**, and any
  player's power creep can switch it on by standing next to the
  controller (not during the owner's safe mode). The controller shows
  whether it is on.
- **A hostile power creep can use no power in a room under safe mode.**

### What a defender's power creep can do, and the answer

| Power | Effect | How to tell | Answer |
|---|---|---|---|
| Stronger towers | Tower damage up 10% to 50% by the creep's level, for 100 ticks a use | The tower shows the effect | Size for it: multiply tower damage by 1.5 whenever the target has a power creep and power is on. |
| Untouchable wall | One wall or rampart tile within 3 tiles of the power creep takes no damage for 1 to 5 ticks; usable every 5 ticks. At the top level one tile can be covered without a break. | Our wall damage on the tile drops to zero while the wall shows the effect | Break **two tiles at once**, more than 6 tiles apart, so one creep cannot cover both. It costs the defender about 1 "ops" a tick: count the ops in their storage from scouting and it says how long they can keep it up. A nuke ignores this power. |
| Faster spawns | Spawning time cut to as little as a fifth, for 1,000 ticks | Blockers and defenders appear much faster than the spawn count allows | In sizing, count each spawn of such a room five times. |
| Shield | A short-lived rampart of 5,000 to 25,000 hits on the power creep's own tile | A rampart appears under it | Small. It only protects the power creep for a few ticks. |

The power creep itself is a target worth planning for: it has 1,000
hits a level, lives 5,000 ticks, and once killed cannot come back for 8
hours. It usually stands on a rampart near the towers. If it steps off,
all fire goes to it.

### What our own power creep could do in a siege, later

We have none; they need a level 8 room and processed power. For the
record:

| Power | Effect | Limit |
|---|---|---|
| Weaker towers | An enemy tower's damage down 10% to 50%, from anywhere in the room, 5 ticks a use | 10 ops per tower per use: six towers cost 12 ops a tick. Needs power switched on in the target room, so our power creep must first reach the controller unless the defender switched it on. |
| Stopped spawn | An enemy spawn within 20 tiles stops for 1 to 5 ticks, usable every 5 ticks | Same condition. Stops blockers and defenders at the source. |
| Untouchable tile, shield, faster own spawns | The defender's tools, used for our side | Same costs. |

### What this means for our own rooms

- **Leave power switched off** in our rooms until we have a power creep
  of our own that gains more from it than an attacker's would.
- **Wall in the controller.** It stops both the CLAIM creep that blocks
  safe mode and the hostile power creep that switches power on.
- Safe mode shuts out every hostile power.

---

## 10. Joint sieges and helping allies

The owner tells the bot ahead of time. The bot never joins a fight it
finds by itself, even an ally's. A joint target is entered on the
approved list with: the room, the ally, the goal, and the agreed time
if there is one.

- **Same sizing, our own healing only.** There is no link between the
  bots, so our margins (section 4) are worked out as if the ally's
  healers did not exist. Their towers-soaking and damage are a bonus.
- **Do not take their tiles.** Only three creeps fit at a wall tile.
  Our squad takes a different entry from the one the ally is at. That
  is "two entries at once" (section 7) for free, and it is the most
  useful thing a second force can do.
- **Never fire where an ally stands.** A mass attack hits every creep
  that is not ours, an ally's included, so the squad never uses it: it
  shoots one named target at a time. Blocking an ally's retreat path
  is as bad as shooting; our block never stands in a corridor an ally
  uses.
- **Fill the gap.** Before sizing, the scout looks at what the ally
  brought. If they lack ranged fighters against blockers, bring those;
  if they lack healing, bring healers and stay out of the breach.
- **Their stop is our stop.** If the ally withdraws, we withdraw,
  unless the owner said the target is also ours.
- **The economy rule holds.** Help for an ally comes out of spare
  capacity like any other siege. If we have none, the bot reports that
  to the owner instead of sending a token force.
- **Nukes** at a joint target are agreed with the ally by landing tick.

Built in change 64: `besiege("ROOM", "ally", "NAME", TICK)` takes the
agreed start as a game tick. The squad is made in time, waits next
door, and walks in at that tick and not before. Healers with nobody of
ours to heal heal the ally's creep in reach that is hurt most. A nuke
seen in flight there, whoever's, clears every creep of ours out of the
room 80 ticks before it lands, and they go back in afterwards. Since
change 77 the squad brings on top what the ally's creeps in the room
lack when it is planned: one ranged fighter if they have none, and up
to two healers if the towers hurt their foremost creep more than their
healing mends. It only counts creeps that are there at that moment.
Since change 67 the squad takes a
different wall from the one the ally's creeps stand at. Since change 75
the squad comes home, and the room leaves the list, once the ally's
creeps were seen there and then none for 200 ticks; if no creep of the
ally is ever seen, the squad fights on, since it was sized to stand
alone.

---

## 11. What to build, in order

Built so far (see `changes/`):

- Step 2, battle model additions: change 42.
- Step 1 as a model: change 43 has the squad's mind (formation,
  healing ahead, changing the way in, stop rule) and plays whole sieges
  in the battle model.
- The unboosted siege with real creeps: change 45. A room named with
  `besiege` is scouted, judged, and besieged by a squad made from spare
  spawn time and spare energy, with relief and a budget. Not seen live
  yet. The controller part of "claim": change 65 (below). Walking in as a
  block: change 60 (the first group forms up two tiles inside the room,
  and the wreckers lead on the way to the wall).
- The boosted version: change 48. Tier chosen from what works and what
  is in stock, boosting before the march, relief boosted too, boosts
  taken off on return. Waits for the labs' side; not seen live.
- Nukes and power creeps: change 50. `siegeplan` weighs a nuke against
  creeps; `nuke("ROOM", "launch")` is the only thing that launches one;
  the squad waits next door until a nuke of ours has landed. Tower
  power and held walls are read from what is seen, and a defender's
  power creep is a target. Not seen live; needs level 8.
- Goal "claim" after the room is beaten: change 65. The room stays on
  the list. The bot looks in every 1,500 ticks; when the owner is
  rebuilding, a pair goes back, shoots the builders and walks over the
  building sites; when the controller has no owner, you are told and
  the room comes off the list. Claiming it stays your decision. A
  controller nobody upgrades is free after what is left at its level
  plus half the full time of every level below: up to 65,000 ticks from
  level 4, 420,000 from level 8. Hastening it with CLAIM costs about
  2.2 energy for each tick taken off, so it is not done. Every level
  lost also takes away the room's safe modes. Not seen live.
- Defenders counted, and a charge at the healers shot down: change 71.
  The scout counts the owner's fighting creeps and builders; sizing,
  the number of ranged fighters and the play-ahead use them; the stop
  rule holds while creeps in the open are being shot down. Not seen
  live.
- Blocking safe mode: change 64. Where the room has a safe mode in hand
  and a tile next to its controller can be walked to from outside, one
  creep with CLAIM is made once the squad is complete, goes in behind
  it and attacks the controller. Made again only when the 1,000 ticks
  run out. Not seen live.
- From the first self-play runs (our siege against our own room):
  change 165. Forming up on tiles of its own, off the crossing and off
  the wall line; a struck creep falls back to healers close by before
  the stop rule counts; a refused second entry says why; a squad that
  never reaches its meeting room comes home, and after two of those no
  more are made until the room is named again.
- A wrecker below half its hits (no WORK part left) keeps its orders,
  steps back behind the healers and leaves with the squad: change 85.
- Defenders met in a fight are remembered for 20,000 ticks and counted
  at later looks though out of sight: change 83.
- Stress runs against walled rooms with fed towers, and four faults
  they found (drains called off wrongly or repeated, a second wall
  broken for nothing): change 81.
- A safety net: an error in the siege code three ticks running stops
  that siege, tells the owner and brings its creeps home: change 78.
- Pulling back, healing next door and going in again with a few more
  creeps, once per siege: change 73. Not seen live.
- Joint siege with an agreed start tick, and staying clear of
  anybody's nuke: change 64 (section 10).
- War of attrition, bouncing on the border (section 15.1): change 52.
  Not seen live.
- Cutting off outposts (section 15.2): change 53, the goal "outposts".
  Not seen live.
- Drain, then break: change 47. Healers empty the towers from the edge
  when the towers spend more than the room earns and little is stored;
  the wreckers follow. Not seen live yet.
- Steps 3 and 4 in part: change 41 scans a room that is in sight and
  reports the ways in and the squad needed (`siegeplan`), and keeps the
  owner's target list (`besiege`). Still missing there: a scout and a
  remembered record, and defenders in the sizing.

The order puts first what also helps
defence and league support, so no piece lies unused while the colony is
small.

| Step | What | Also useful for | Needs |
|---|---|---|---|
| 1 | **Squad movement:** several creeps that move as one block, keep formation, swap places, and share one target and one healing plan | Defence sorties, guarding outposts, helping the league | Nothing new. Useful now. |
| 2 | **Battle model additions:** TOUGH boosts, tower energy and refilling, wall repair, healing only from healers in reach (the error found on 2026-12-24), creep life | Better defence planning | `src/combat/BattleSim.ts` |
| 3 | **Room scouting record:** walls, towers, tower energy, storage, safe mode state, free tiles outside each wall | Expansion choices, knowing the neighbours | The scouting that exists |
| 4 | **Entry scoring and sizing** (sections 4 and 7), run as a report only: "this room would need this squad, at this cost" | Tells us how strong our own walls are when run on our own rooms | Steps 2 and 3 |
| 5 | **Non-boosted siege** with the state table of section 5 and the reactions of section 6, behind the approved-target list | - | Level 6 to 7, steps 1 to 4 |
| 6 | **Boost supply:** labs making or the terminal buying compounds, a stock rule, boosting before departure, taking boosts back | Boosted defenders, which matter much sooner | Level 6, labs and terminal |
| 7 | **Boosted siege:** the same plan with boosted bodies, relief waves and the CLAIM creep against safe mode | - | Level 7 to 8, step 6 |
| 8 | **Nuke watch and nuke choice:** see incoming nukes and react (section 12); later the cost comparison of section 8 and the launch, which always asks the owner | Defence against nukes, needed long before we own a nuker | The watch: nothing. The launch: level 8. |
| 9 | **Power creep awareness:** note in the scouting record whether power is on and what a room's power creep does; count it in sizing | Defence sizing against a player who has one | Step 3 |

Until step 5, all of this is reading and reporting. It adds no code
that sits idle: steps 1 to 4 each have a use on the day they are
merged.

Whoever builds a step should bring this document up to date in the
same pull request.

---

Since change 96 a room held by a strong melee creep in its ramparts can
be answered by shooting the wall down from two or three tiles away,
where that creep cannot strike: ranged fighters and healers, no
wreckers, a gap three tiles wide, every step on ground at least two
tiles from a rampart. Only where no tower fires, and without boosts only
against low walls. Still not built: filing through the gap under tower
fire, and moving as a two by two block.

### What the practice matches against our own rooms changed (changes 195 to 253)

Since December 27 the bot besieges its own level 5 and level 6 rooms in
the Sim Lab, from a level 8 home. Each replay showed one fault, and each
change below answers one:

- **195:** the squad measures the defender's wall repair only from work
  it really did at the wall, not from work it had ordered and not done.
- **196:** in a passage one tile wide the squad walks as a column
  instead of each kind of creep waiting for the other's rear.
- **198:** in a column the ranged fighter stays behind the leading
  wrecker. Border bouncing (section 15.1) ends when its creeps are
  killed for less tower energy than they cost.
- **199 to 201:** the squad crosses the border at the exit nearest on
  foot to the wall it will break, breaks that wall first, and the wall
  is chosen with the border in mind that the squad comes over. This is
  the "which way in" of section 4, which until then looked only at the
  wall and not at the walk to it.
- **205:** after a wall has fallen, the walk to the next wall is judged
  before it is made. Where one creep would lose more than half its hits
  on the way, the squad goes home whole. And a struck creep with less
  than 60% of its hits is given no time to "close up": those ticks count
  toward leaving.
- **206:** that 60% rule applies only once the squad has settled at the
  wall; on arrival a struck creep may close up as before.
- **207:** after a wall has fallen and the next one is a walk away, the
  whole squad first gathers just inside the gap, each creep on a tile
  of its own on the far side, as it does at the border. Only then is
  the next wall chosen, and the walk is judged for a block (three
  healers beside the creep that is hit) instead of a file (two). Where
  even a block cannot be healed the squad goes home whole without
  going through the gap, and it goes home when a creep falls below half
  its hits while gathering. Where there is no room to gather, or it
  takes over 40 ticks, the walk is judged as a file as before.

- **208:** the practice match showed 207 losing a wrecker: a one-tile
  gap lets one creep through a tick, and the first walked to the
  gathering ground alone under 750 to 990 a tick. Now nobody goes in to
  gather where the towers do more there than the healers mend at range
  from outside; the walk is then judged as a file, as before 207.

- **210:** where the walk on cannot be healed in file but could be as a
  block, the squad first breaks the wall beside the gap, until two
  tiles side by side are open, and goes through two abreast. A tile the
  defender builds back is broken again; after six walls in one fight
  the squad goes home.

- **211:** while the wall beside a gap is being broken, nobody goes
  through the gap: orders to move away from the places at the wall are
  dropped. A ranged fighter had gone through alone and died.

- **212:** the practice match showed the widened gap working and the
  walk after it failing: the squad went through in a string with a
  healer at its head and lost two of nine. Widening and walking through
  is switched off (one setting); the squad goes home whole after the
  first wall again.

- **213:** the planner looks past the first wall before it makes a
  squad, and the walk judgement counts boosts. Worked out on paper: no
  unboosted squad a level 8 home can make has the healing to win
  against the level 5 room (1,950 a tick at the far wall); a boosted
  one has, from tier 1.
- **215:** the first boosted practice siege showed three faults before
  any fighting: labs too slow for a squad, one wrecker of three at
  work, and a change of way in reckoned at full strength. Each wrecker
  now keeps its front tile at a wall, a change of way in is judged at
  the pace really reached, and the labs are told the whole squad's need
  when gathering starts. The practice room now exists in our own test
  world.

- **218:** with all three wreckers at work the first wall fell in 47
  ticks, and the squad then lost four of seven walking on as a string,
  healers first and the fighter last, the towers on the tail. While a
  squad marches as a column, and on its way out, no creep now steps
  ahead unless a mate further back stands beside it.

- **219:** squads stood for hundreds of ticks in the strip between the
  border and the wall, two creeps changing places every tick while
  each waited for a healer. A wrecker now goes where healers already
  wait. And the rule of 218 holds from the first step through the gap
  of a fallen wall, where the file strung out as before.
- **220:** the first practice match a boosted squad won (six of seven
  home; a second run lost three). In both the ranged fighter went
  through the gap last, two tiles behind the nearest healer, and died.
  A boosted squad in file now lets it through early.
- **221:** four more runs, no win: the healers went through first and
  the last wrecker died. The squad now takes turns through the gap, a
  healer last. Walk in clean in three runs of four, one win in four.
  The way out is the main loss now.
- **222:** five of eleven deaths were the last creep to leave. Healers
  now leave last and stay at the way out until the others are there.
- **224:** reordering the file only moved the loss to the creep
  furthest from the healers. A boosted squad that walks on now takes
  five healers, does not gather out of their reach, and leaves in a
  strict order. Two wins in four runs; what is still lost is single
  creeps that leave the group.
- **249:** with a strong gate the planner chose a wall behind the
  base, twelve times of twelve, and the squad lost four to eight
  creeps on the walk there. The walk from the border is now judged
  first, and such a wall is not chosen. Border probes no longer cross
  at the wrong tile.
- **253:** in a room whose entrance is a pocket closed by ramparts,
  squads stood in the pocket for up to 700 ticks and lost one to six
  creeps. On entering, a squad now takes the first wall it can walk
  to from where it stands, and goes home whole if there is none. A
  wrecker the border carried back out still counts as a wrecker.

Where this stands: against the level 5 room an unboosted siege is
refused before any creep is made. A boosted one breaks the first wall
in the practice match and has not yet reached the second; in our test
world, which has no defenders or wall repair, it takes the room.
Against the level 6 room the squad works at the wall but the wall
outlasts it. To get further a squad must walk in formation (wreckers in
front, healers beside and behind, the same order on the way out) and
bring more healing; neither is built. Also not built: a check at the
moment of marching that the oldest creep still has the ticks the wall
needs.

## 12. The same list, read as the defender

Every row above is also a test of our own rooms. What it says we should
have, roughly in order of value:

1. **Something that hurts in every room, at range.** Our blockers
   worked only because the first wave had no weapon. Against a wave
   with one ranged fighter they would have lasted a tick each.
2. **Walls of even strength.** An attacker scores entries as in section
   7 and takes the weakest tile far from the towers. Raise the weakest
   rampart first, and count distance from the towers as weakness.
3. **Towers that reach the whole wall**, or walls pulled in until they
   do. Tower damage at the wall is the number the attacker's whole
   sizing rests on.
4. **Energy in reserve for the towers**, and haulers that keep filling
   them under fire. A drained room falls to an unboosted force.
5. **The controller walled in**, so a CLAIM creep cannot block safe
   mode. And safe mode used on the bot's own judgement of the fight
   (the battle model), not held back for a worse day that the breach
   makes certain.
6. **A second line**, so a breach of the outer wall is not the end.
7. **Watch the room before ours.** A force that gathers one room away
   for more than a few ticks is in state 3 of section 5. That is the
   moment to spawn defenders, not when it steps in.
8. **Watch for nukes.** A nuke shows 50,000 ticks before it lands.
   Raise the ramparts over towers, spawns, storage and terminal on the
   25 tiles it covers above 5 million (10 million at the centre), or
   accept the loss and move what can be moved. Walk every creep out of
   the room just before landing and back in after, and expect a squad
   on the next tick.
9. **Keep power switched off and the controller walled in** (section 9).
10. **Kill the healer that strays, cut off whoever enters alone, never
   chase.** These won the fight, and a careful attacker (this plan)
   removes them. So they are a bonus, not the defence.

---

What shooting a wall from a distance (change 96) means for our own
rooms: a melee defender in the
ramparts does nothing against a squad that shoots from three tiles off.
The answers are a tower that fires (the tactic is refused against one),
walls high enough that shooting takes too long, a ranged defender in the
ramparts, or repairing the tile that is being shot.

## 13. Starting values, in one place

| Value | Starts at | Section |
|---|---|---|
| Healing over damage taken | 1.25 times | 4 |
| Healers that may be lost with healing still enough | 1 | 4 |
| Ticks a front creep must survive unhealed | 2 | 4 |
| Share of working time the breach may take | 60% | 4 |
| Working time each creep must have on arrival | 1,000 ticks | 4 |
| Overlap of relief wave and first wave | 150 ticks | 4 |
| Age of the scouting picture when deciding | under 500 ticks | 5 |
| Width of gap before going in | 2 tiles | 5 |
| Ticks of healing behind damage before withdrawing | 3 | 6 |
| How often the entry is scored again | every 25 ticks | 7 |
| Other entry must be quicker by | 30% | 7 |
| Delay a siege may cause to labs, factory and mineral work | 50 ticks in any 1,500, per room | top |
| Delay a siege may cause to energy income | none | top |
| Tower damage counted when the target has a power creep | 1.5 times | 9 |
| Spawns counted when the target can speed them up | 5 times | 9 |

## 14. Open questions

- Whether 50 ticks in 1,500 is the right size for "a marginal delay".
  It is a first guess.
- How to put a market value on compounds and ghodium for the cost
  comparison of section 8 when nothing has been traded yet.
- The power creep answers in section 9 are reasoned from the rules, not
  seen in a fight. The first real sighting should be written up here.
- A joint siege is told to the bot by console (change 64). What an
  ally's bot does next to ours has not been seen; the first joint
  siege should be written up here.
- Cutting a target's terminal supply (an idea from the research on the
  season's terminal nodes, not checked): two terminals trade only if
  their rooms touch or a chain of active nodes links them, and a
  destroyed node stays away for about 5,500 ticks. A target whose
  rooms do not touch each other could be cut off from energy and boost
  deliveries that way. Needs a test of what damages a node.

## 15. Siege as a war of attrition

A siege does not have to break a wall. It can also make the defender
spend more than we do, until the towers are low enough for one of the
plans above, or simply for as long as the trade is good. Two tactics.

### 15.1 Bouncing on the border

A creep left standing on an exit tile changes rooms every tick without
moving. It is in the target room, and under its towers, only every
other tick, and it needs no MOVE once it is there. Each tower shot costs
the defender 10 energy, hit or miss.

What the numbers say (towers at 20 tiles or more do 150 a shot):

| Body | Our cost | What happens | Their cost for 1 of ours |
|---|---|---|---|
| Scout, 1 MOVE | 50 | Dies to the first shot | 0.2 |
| TOUGH only | 10 per 100 hits | 15 of ours per shot absorbed | 0.7 |
| 7 HEAL, 4 to 7 MOVE, against one tower | about 2,000 | Heals every volley, lasts its whole life | about 3 |

So TOUGH alone never pays, and a bare scout pays only when six towers
all fire at it. What turns the trade is healing that covers the fire.
TOUGH is still the cheapest way to live through one volley, which makes
it the right body for a probe. The body is not fixed: every mix of
TOUGH, HEAL and MOVE the spawn can afford is tried, and the one that
drains most per energy of ours is used. A long walk favours more MOVE.

How it runs:

1. **Choose the exit** on the side we come from where one volley hurts
   least.
2. **Probe**: one creep of TOUGH and a single MOVE, sized to live
   through one full volley. What it loses shows whether the towers fire
   at the border at all, and how many. If none fires in 8 passes, stop:
   it cost one probe.
3. **Bounce**: up to two creeps of the chosen body. One that is hurt
   below half steps off next door and heals first.
4. **Every 500 ticks**: if the towers spent under 300 energy on it,
   the defender has stopped paying, so stop. Otherwise look again at
   whether going in, or draining while standing, now works, and change
   to that.

It is chosen when going straight in and draining both fail, and only
when the defender would spend at least 1.5 for each 1 of ours. A room's
own sources bring in 10 a tick each; one tower fired at every other
tick costs it 5. Whether outposts feed the room is not seen from the
border, which is the reason for 15.2.

The same trick against us fails: our towers do not fire at a creep
within a few tiles of the edge unless the shot kills.

### 15.2 Cutting off the outposts

A room's outposts have no towers, so small fast bodies can do this
long before we could stand at a wall.

- **Find them**: rooms within two of the target where the named
  owner's creeps mine or haul, or that the owner has reserved.
- **Force**: a pair at most per room (a ranged fighter that heals
  itself, or one fighter and one healer). This is the "not a large
  force" rule for rooms where others also work; the number is
  `SIEGE_RAID_CREEPS`.
- **Targets, in order**: the reserver (an unreserved source gives half),
  miners, haulers; containers after that. Roads are left.
- **Only the named owner's creeps and buildings.** An ally's or a
  bystander's creep is never attacked, and no area attack is used while
  one stands within its reach. Ally buildings, controllers and
  reservations are left alone. Raiders keep off roads and do not park.
- **Guards**: when the defender's guards in the room are stronger than
  the raiders, leave for the next outpost and come back later. What the
  guards cost is counted as the defender's spending.
- **If an ally's creep hits ours**, leave the room, as the league rule
  says.
- **Stop** when the defender no longer works the outposts, or when the
  trade falls under the same 1.5 for 1.

Built in change 53 as the goal "outposts": `besiege("ROOM", "outposts")`
names the player by their room, and the raiders work the rooms around
it. Since change 60 a siege that cannot be fought at the room itself
raids the outposts meanwhile, and a guard that can only strike from
next to it is kept three tiles away and shot instead of fled from.
The room found empty everywhere is looked at again only after 15,000
ticks, so an owner without outposts costs one pair of raiders.

Two things were weighed and left out, by the numbers:

- **Wearing down a reservation.** An attack on a reserved controller
  takes off 1 tick per CLAIM part per tick. A CLAIM part costs 600 and
  lives 600 ticks, and the defender's reserver adds its parts back each
  tick. Killing the reserver costs a few shots, after which the
  reservation runs out by itself. So the reserver is the target.
- **Breaking containers.** A container has 250,000 hits and costs 5,000
  to rebuild. A pair of raiders shoots about 200 a tick: 1,250 ticks,
  most of both their lives, for 5,000 of the defender's energy. That is
  near 1 for 1, under the 1.5 the plan asks for.

