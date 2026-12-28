# 0219 Siege: no more standing in the strip by the border, and the file through a gap holds

(Change 0218 was numbered 0217 when it was merged, the same number as
another change of that hour. It is renamed here; nothing else in it
changed.)

## Why

The practice match after change 0218 showed two things.

**The squad stood still in the strip by the border.** Our level 5
practice room has a strip one tile wide between the room's edge and its
wall. Twice a squad entered into that strip and stood: two wreckers and
a healer for 216 ticks while the third wrecker worked alone, and on a
second entry five creeps for 320 ticks with nothing done at all. They
were not frozen. Two creeps changed places every tick: the wrecker in
front waited for a healer to come up beside it, the creep behind it had
that healer beside it and stepped forward past the first, and the next
tick it was the other way round. The rule that makes a wrecker wait for
a healer is older than change 0218, and so is this fault.

**The file through the gap was as long as before.** The rule of change
0218 only applied once a squad had jammed in a passage, or on its way
out. A squad coming through the gap of a wall it has just broken does
not jam: it goes through one a tick and strings out.

## What changed

- **A wrecker goes where healers already wait.** A healer standing
  beside the tile a wrecker is going to counts like a healer beside the
  wrecker itself. And in a column, so does a wrecker next to it that
  has a healer beside it: the first of two wreckers in a file no longer
  waits for a healer it can never have beside it while it waits.
- **Through the gap of a fallen wall the squad walks under the rule of
  change 0218 from the first step**: nobody walks away from the creep
  behind it.

## Checked in the test world

The three arrangements the matches showed are placed in the rebuilt
practice room. In each, all three wreckers are at the wall within 20
ticks and it falls in under 70. Two of the three fail on the code
before this change.

On the walk from the first wall, under towers that aim as our own
defence does, the weakest creep keeps 83% of its hits (68% after change
0218, 53% before it).

## Tried and not kept

A set order for the file (wrecker, healer, wrecker, healer, fighter,
healer, wrecker), so that the ranged fighter is not the tail. Getting
into that order at the gap, under fire, cost more than the order gave:
the weakest creep fell to 32%, and six other fights in the test world
turned. Who walks last is still left to where the creeps happen to
stand.

## Still open

The test world has no defenders, no builders and nobody rebuilding the
first wall behind the squad. In the matches up to three melee defenders
join the towers (1,860 to 2,100 a tick on one creep) and the first wall
was back at 82,000 hits before a second entry.

## Where to look

`beside` and `linked` in the wreckers' rule and `leashed` in
`SquadBrain.policy`; `file` on the squad's plan, set in
`SiegeProcess.fight`. Tests: "sets all three wreckers to work in the
practice room..." (three placements), "walks on from the first wall...".
