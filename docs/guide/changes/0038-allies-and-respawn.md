# Change 38: allies end a war, and a clean start after a respawn

## Why

Drenin is negotiating an alliance with Casualkilla420, who is in a
league with Raithe and Psyche. If it comes through, the account
respawns to another room. Two things had to be ready.

## What changed

- `ally("Name")` now also ends a war with that player: the
  declared-enemy mark, the war mark, the remembered hostile acts and
  their weight are cleared. An ally is never fired on first, and the
  staging rule does not apply to them. One limit stays for a player who
  was hostile before: a large armed group of theirs waiting in a room
  of ours still counts as an attack. `forgive("Name")` before
  `ally("Name")` removes that limit too.
- After a respawn the bot starts clean by itself. When the account owns
  a room and none of the colonies in Memory is a room it owns, Memory
  is cleared, except what was learned about other players and the log
  settings. Nothing needs to be done by hand.

## First spawn in W29S22

The bot's own rule (most open ground, then nearest the sources and the
controller) gives tile 15,20 for sources at 20,5 and 30,27 and the
controller at 13,10.

## Follow-up: allies that last, and rooms agreed with them

- An ally the owner named is not dropped for a stray shot. Only a
  sustained attack ends the alliance: 10 hostile acts within 100 ticks
  (`ALLY_BREAK_ACTS`, `ALLY_BREAK_TICKS`). The first act in a window is
  reported to the owner; nothing is held against the ally until then.
- A respawn also clears the war marks: a war was about rooms that are
  gone. Who was hostile before is kept.
- While the owner has allies, the bot claims only rooms on the agreed
  list. `agree("W29S23")` adds a room, `disagree("W29S23")` removes it.
  The list is kept through a respawn. An agreed room may touch an
  ally's room; any other room is refused with the reason "not on the
  list of rooms agreed with our allies". With an empty list the bot
  claims nothing.

Not done yet: harvesting in rooms outside the list only where no ally
works, and a note when such a room suits us better than the ally.

## Follow-up: harvesting beside allies

Drenin's rule: the agreed rooms are ours; elsewhere defer to allies;
where allies already work inside our rooms, work around them; if they
fight back, hold off for a while.

- A room outside the agreed list in which an ally digs is left to
  them, also when we were there first.
- Inside the agreed rooms an ally's diggers are worked around: the
  source counts as shared, as with any peaceful neighbour.
- If an ally attacks our creeps in a room that is not our own colony,
  that room is left alone for 5,000 ticks (`ALLY_BACKOFF_TICKS`). The
  ally stays an ally.

Not done yet: the note that says when a room outside the list would
suit us better than the ally who uses it.

## Follow-up: free passage for allies, with one limit

The league's terms: they travel through our rooms; we do not block or
harm them. Drenin's stance: trust, but be prepared.

- Creeps of an ally the owner named are no longer in a room's list of
  threatening creeps. So an allied army marching through, or waiting
  next door, orders no defenders, draws no tower fire, starts no siege
  or war footing, triggers no safe mode and makes no worker flee.
- One limit stays, in rooms we own: an armed group of more than 50
  offensive parts (`ALLY_PARK_PARTS`) that stays within 3 tiles of one
  spot for 150 ticks (`ALLY_PARK_TICKS`) is read as an attack and ends
  the alliance at once. Walking through never counts, however large.
- Hostile acts by an ally are still read from the room's events, so a
  sustained real attack (10 acts in 100 ticks) ends the alliance too.

Not done yet: a walkable corridor past our ramparts for allies, a
"league" standing of its own, and the lists of no-go and ask-first
rooms.

## Follow-up: the league, and rooms in three groups

Drenin: "We should classify these as more than allies. Maybe Leagues."

- `league("Name")` marks a league member. It is an ally plus: free
  passage, room agreements, deference when harvesting, stepping away
  where they fight back, and a stray shot is not held against them
  (10 hostile acts in 100 ticks ends it). A plain `ally("Name")` is
  only "never fired on first" and loses that on one hostile act, as
  before. `players()` shows which is which. `unally("Name")` ends both.
- A large armed group of a league member parked in a room we own
  (more than 50 offensive parts for 150 ticks) is reported to the
  owner, at most once per 3,000 ticks. The bot does not fire and does
  not end the league over it; only real harm does.
- Rooms are in three groups, all set by console and kept through a
  respawn:
  - agreed: `agree(room)`. The only rooms claimed while there is a
    league.
  - no-go: `nogo(room)`, `unnogo(room)`. Never claimed or harvested.
  - everything else is "ask first". The bot does not claim it, and
    leaves it when a league member digs there, but writes down that it
    would like it and why, in `Memory.wanted`. `rooms()` prints all
    three groups with those reasons. `agree(room)` after the league
    says yes.

## Follow-up: what patience does not cover, and leftovers of earlier owners

- A league member who attacks our controller is out of the league at
  once: the game allows one such attack per 1,000 ticks, so counting
  to ten would never end. A hit on one of our buildings in a room we
  own counts for three of the ten.
- A league member's CLAIM creep within 3 tiles of our controller is
  reported to the owner, not shot.
- (Taken out again in PR 85.) For one deploy the bot removed built
  walls and other players' buildings in a room it owns. It took down
  the 24 old walls in W29S22 before the owner's objection arrived:
  such walls can help the defence. The rule now is to keep leftovers,
  plan our own line as though they were not there, spend nothing on
  raising them, and remove a single one only when it stands on a tile
  the plan needs or shuts off a source, the controller or a needed
  path. That narrow removal is not built yet.

## Follow-up: reaching the good agreed rooms

Of the ten agreed rooms only three have two sources, and two of those
lie three rooms from W29S22. The account may own four rooms, so a claim
spent on a near one-source room as a stepping stone is a claim lost.
With a league and an agreed list, a colony now founds another up to 4
rooms away (`EXPAND_RANGE_AGREED`) instead of 2, and scouts sent to
look for a room to claim visit only the agreed rooms. A source is worth
20 points and each extra room of distance costs 4, so a two-source room
three rooms off beats a one-source room next door. One-source rooms
nearby stay useful as outposts.
