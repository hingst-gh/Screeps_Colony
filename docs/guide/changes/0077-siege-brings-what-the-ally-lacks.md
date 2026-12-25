# Change 77: in a joint siege the squad brings what the ally lacks

Built ahead from the simulator. Not seen live: no siege has been run,
and none starts until the owner names a room with `besiege`.

## What it does

A squad for a joint siege is sized to stand alone, as before. When it
is planned, the process now also looks at the creeps of the ally or
league member that are in the target room at that moment, and adds:

- **One ranged fighter** if none of them has a RANGED_ATTACK part.
  Cheap creeps standing in a gap stop a squad that cannot shoot; that
  is how the first wave of the siege against us was stopped.
- **Up to two healers** if the towers do more damage to the ally's
  foremost creep than all the ally's HEAL parts there mend.

The owner is told what was added and why, for example "the ally has no
ranged fighter there, so the squad brings 0 more healer(s) and 1 more
ranged fighter(s)". The extra creeps count toward the siege's cost and
budget and are made under the same economy rules as the rest.

## Limits

- It sees only creeps that are in the room when the squad is planned.
  An ally that arrives later is not counted; the squad is not changed
  afterwards.
- The squad never has more than five ranged fighters.
- Boosts on the ally's creeps are not read, so boosted healing there is
  undercounted and we may bring healers that were not needed.

## How it was checked

Three unit tests of the rule, and the played joint siege now checks
that a ranged fighter is added for an ally whose one creep has none.

All 726 tests pass, and the build succeeds.

## Settings (Tuning.ts, a starting value)

| Setting | Value | Meaning |
|---|---|---|
| `SIEGE_ALLY_EXTRA_HEALERS` | 2 | Most healers added for the ally |
