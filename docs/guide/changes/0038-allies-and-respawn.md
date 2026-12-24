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
