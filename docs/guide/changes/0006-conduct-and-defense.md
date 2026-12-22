# Change note 6: conduct toward other players, and defense

## What this adds

The rules you described for dealing with other players, and the defense
that goes with them. Everything is decided from what happens in a room,
not from any particular room.

### Active now

**Stances.** Everyone is Neutral until they do something. Hostile comes
only from a player's own act and wears off. Cooperative comes from your
`ally("name")` or from 2,000 ticks of their creeps being in your rooms
without a hostile act.

**Hostile acts.** Attacking your creeps, structures or controller. And
staging, your rule: a Neutral player's combat creeps waiting in your room.
I set the thresholds as: at least 2 combat creeps, at least 2 combat roles
between them (attack, ranged attack, healing), each staying within 3 tiles
of one spot for 25 ticks. A group walking through does not count, and
staging is never held against a Cooperative player.

**Players who were hostile before.** Your caveat: a player who has ever
been hostile keeps a lasting mark, which does not fade when the hostility
does. Whatever their standing afterwards, Cooperative included, they may
keep at most 10 offensive parts waiting in your room. I count attack and
ranged attack parts, added up over all their creeps that have waited 25
ticks, so one big creep counts as much as several small ones. More than
10 is treated as staging and makes them Hostile again. A player who was
never hostile and became Cooperative has no such limit, as you accepted.
`forgive("name")` removes the mark as well as the hostility.

**How long hostility lasts.** One attack on a creep lasts 6,000 ticks,
three times the 2,000 it takes to become cooperative. The code works one
out from the other, so changing either keeps the ratio. Harming a building
counts double, the controller triple, and repeated acts add up to at most
five ordinary acts' worth (30,000 ticks). A Cooperative player who attacks
is Hostile at once.

**Where the bot attacks.** Hostile players' creeps, in rooms you own, and
nowhere else. Invaders and Source Keepers always.

**Defense.**

- A threat level from 0 to 3, weighing attackers' damage and healing
  against the towers.
- Towers all shoot the attacker they hurt most after its healing.
- Workers step away from attackers that can hurt them.
- Defenders (close-combat, up to 3) when towers cannot hold or there is no
  tower. This is what protects a room below controller level 3.
- Ramparts over the spawn and towers from stage 2, kept at a strength that
  rises with the controller level. The design had them from stage 3; I
  brought them forward because they cost little at level 2.
- Safe mode only when a dangerous attacker is present and a spawn or tower
  is under half health.
- Email to you, at most once per player per 5,000 ticks, when a Neutral
  player brings armed creeps into your room, and when a player turns
  Hostile.
- The controller is signed with the text in `CONTROLLER_SIGN`.

**Commands.** `players()`, `ally("name")`, `unally("name")`,
`forgive("name")`, and `explain("Conduct")`.

### Waiting on later parts of the bot

| Rule from the design | Waits for |
|---|---|
| Gifts to Cooperative players; becoming Cooperative by sending resources | a terminal |
| Territory beyond owned rooms: reserved rooms, outposts, planned claims | outposts and expansion |
| Sharing rules in neutral and Source Keeper rooms; escorts | outposts |
| A hostile act inferred from an unexplained death | creeps working outside owned rooms |
| Taking a room the bot has signed; nukes | expansion and intel |
| Squads that hunt hostile creeps in territory | outposts |
| Safe mode chosen across several rooms | a second room |
| Ramparts over storage, terminal and around the controller | storage |

## Why it is built this way

- Each rule is its own function in `src/conduct/Rules.ts` and has a test.
  Changing a rule means changing one function or one number in
  `Tuning.ts`.
- Defense never decides who is hostile. It reports what it saw to Conduct
  and asks whether it may attack this creep in this room.
- Hostility as a fading weight gives both things you asked for: it fades,
  and repeat offenders stay hostile longer.

## How it was checked

139 tests pass. In simulation: two combat creeps of different roles
waiting 25 ticks are treated as hostile, the same pair walking through are
not, and a cooperative player's pair are not; with no tower, a worker next
to a raider steps away, defenders are made and kill it, and no more are
ordered afterwards; an unarmed visitor causes nothing; the spawn gets a
rampart that is kept up; the controller is signed.

Not proven: any of this against real players or real invaders. The
simulator's enemies do not fight back, so defender strength and the flee
distances are estimates.

## Things you may want changed later

In `src/config/Tuning.ts`:

- `COOPERATIVE_AFTER_PEACE_TICKS` (2,000) and `HOSTILITY_TO_PEACE_RATIO` (3).
- `ACT_WEIGHT` and `HOSTILITY_MAX_WEIGHT`.
- `STAGING_MIN_CREEPS`, `STAGING_MIN_ROLES`, `STAGING_AREA`, `STAGING_TICKS`,
  `STAGING_PARTS_ONCE_HOSTILE` (10).
- `DEFENDERS_MAX`, `DEFENDERS_PER_ATTACKER`, `FLEE_RANGE`, `FLEE_SAFE_RANGE`.
- `RAMPART_HITS` per controller level.
- `CONTROLLER_SIGN`, `ALERT_COOLDOWN_TICKS`.

Calls I made that you may see differently:

- Peaceful time is counted only while a player's creeps are in your own
  rooms, because that is the only contact the bot has today.
- Staging counts only in rooms you own.
- Healing parts do not count toward the 10-part limit, and `forgive`
  clears the once-hostile mark. Say so if you want either the other way.
- A Hostile player's harvesters in your room are attacked too, like any of
  their creeps.
