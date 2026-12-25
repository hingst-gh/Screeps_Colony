# Change 55: level 3 energy put to work

Found by playing W29S22's own terrain in the simulator from the first
tick to level 4, with tired creeps switched on and a one-source room
to the right and one below, as the real room has. Not seen live yet.

## What the run showed

At level 3 the room dug 30 energy a tick and put 19 into the
controller. The spawn stood idle two ticks in three. Two things held
it back:

1. **Energy sat in containers.** The upgrade budget grew with unused
   energy, one WORK part for each energy a tick needed to spend it
   within 300 ticks. Without storage the only places to pile up are
   four containers of 2,000, so the budget stopped growing at about 20
   parts while the containers stood full.
2. **The rooms next door were not reserved until level 4.** A reserved
   room's source holds 3,000 instead of 1,500. The rule wanted two
   CLAIM parts (1,300 energy), which the spawn cannot make before
   level 4.

## What changed

- `EXCESS_SPEND_TICKS` 300 → 100. Unused energy above the reserve is
  to be spent within 100 ticks, so the crew of upgraders grows three
  times as fast with what lies about. With storage the reserve kept
  back is unchanged.
- **A standing reserver.** With one CLAIM part a reserver only keeps
  pace with the countdown: the room stays reserved exactly as long as
  one stands at the controller (checked in the game's engine code,
  `reserveController.js` and `controllers/tick.js`). `ReservePlan` now
  allows that where it pays: one reserver per stay, the next made
  early enough to arrive before the first dies. From 1,300 energy the
  two-part reserver takes over as before.
- The simulator's reservation rule now matches the engine: a new
  reservation starts one tick ahead. Before, a one-part reserver never
  held a room there.

Nothing changes for a room shared with another player: it is still
not reserved, because a reservation would shut them out.

## Measured (simulator, same room, 18,000 to 20,000 ticks)

| | Level 3 at | Level 4 at | Dug at level 3 | Into the controller |
|---|---|---|---|---|
| Before | 6,486 | 16,041 | 30 a tick | 19 a tick |
| Standing reservers only | 6,486 | 15,576 | 40 | 20 |
| Both changes | 6,344 | 14,560 | 40 | 26 |

Level 3 takes 8,216 ticks instead of 9,555. The gap between 40 dug
and 26 upgraded is the creeps themselves (about 8 a tick), ramparts
and roads, and what upgraders lose refilling.

## What to look for live

At level 3: "reserving ROOM: with one CLAIM part a reserver has to
stand there the whole time" in the spawn list, one reserver in each
room next door that we mine alone, and its source showing 3,000. In
`explain("Upgrade W29S22")` the unused energy should stay under about
3,000 once the extensions are built.
