# 0152: HEAL parts and part order in squad() by hand

## Why

The owner asked to mix and match team composition and bodies. The bot
could choose fighters with HEAL parts of their own (note 0150) and the
split part order (note 0146); `squad()` by hand could not ask for
either.

## What changed

The list form of `squad()` takes two more entries for guards and close
fighters: `[how many, sets, TOUGH, HEAL, "split"]`.

    squad("W27S22", { fighter: [2, 6, 2, 1, "split"], healer: 1 })

is two close fighters of 6 sets with 2 TOUGH in front, one HEAL part at
the back and half their weapons ahead of the MOVE parts, plus one
full-size healer. HEAL is at most 3 a creep, 300 energy each with its
MOVE, and comes out of the room's capacity before the sets. For ranged
guards and healers the two entries are ignored.

## Also looked at, nothing changed

W26S21 was reported with 4,081 energy unused and a storage site at 0.
That reading was taken at tick 75789940, the tick the room reached
level 4: the site had just been placed and the first of three extra
builders ("because 4613 energy lies unused") was made in that tick.
The upgraders stood back for the builders as intended. To be checked
at the next live reading: the storage site's progress.

## Limits

Boosts cannot be set by hand. Not seen live.
