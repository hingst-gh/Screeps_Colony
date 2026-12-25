# 0071 Siege: the defender's creeps are counted, and a charge at the healers is shot down

**Why.** Until now the bot judged a room by its towers and walls alone. The
creeps of its owner were not in the numbers, and the played-ahead check had no
defenders in it. And the move that beat the first wave of the siege on us,
melee creeps walking round the front and hitting the healers, sent the squad
home every time in the battle model: two creeps of 20 ATTACK (5,200 energy)
turned away a squad four times their cost.

**What changed.**

- **The scout counts creeps.** Of the room owner's creeps it notes those that
  can fight and those that can mend a wall. `siegeplan` prints them:
  "Defenders seen: 2 that can fight (300 a tick from the wall, 50 a tick at
  range); 1 that can mend a wall, by 300 hits a tick."
- **They go into the sizing.** The two strongest melee creeps are taken to
  stand on the wall and hit the front creep; ranged creeps reach the healers
  too; builders' mending is taken off the wall damage.
- **Enough ranged fighters, or no siege.** The squad brings the ranged
  fighters to shoot down the two strongest melee creeps in 12 ticks, five at
  most. If five are not enough the answer is "not possible", with the reason.
- **The play-ahead has the defenders in it,** standing where the scout saw
  them and fighting from their ramparts.
- **The squad holds through a charge.** The stop rule used to leave after
  three ticks of healing below damage, which is just before the ranged
  fighters have killed anyone. Now, when the damage healing cannot cover
  comes from creeps standing in the open in our ranged fighters' reach, and
  the creep they hit will outlast them, the squad stays and shoots.

**Played in the battle model** (squad of 3 wreckers, 4 healers, under one
tower): two creeps of 20 or 25 ATTACK are killed with no loss and the wall
falls, with three ranged fighters or more. Three creeps of 25 ATTACK are
still too much for four: the squad leaves whole.

**Effect on the live bot.** None until you name a room.

**How it was checked.** `npm test`. New tests for the scan, the sizing, the
decision with and without defenders, and the two charges above.
