# 0153: False dead-end marks no longer spread from room to room

## What was seen

Ticks 75789300 to 75790500, from the live readings: W29S22's remote
haulers crossed room borders 194 to 289 times each, a scout 452 times.
The returns of the W27S23 and W28S22 sources in that time are too low
for it.

## Cause

A creep that walks into a part of a room shut off from the edge it
needs writes the opening down as a dead end ("pocket") and walks back
out, so the next creep takes another opening. Two things were wrong:

1. When every opening into the *next* room was marked, the creep found
   no exit tile, concluded that the room it *stood in* was the dead
   end, marked the opening it had come in by, and walked back. The
   room before then had all its openings marked, and so on: the marks
   ran backwards from W29S26 through W29S25, W29S24 and W29S23 to
   W28S23 in about 4,000 ticks. By terrain each of those rooms is one
   connected piece.
2. A mark did not say which edge could not be reached. A corner shut
   off from the north edge turned away creeps bound south as well.
   Marks last 20,000 ticks.

What made the very first marks in W29S26 is not known. One candidate
is closed here too: the search that asks "can the onward edge be
reached" had the usual 2,000 steps, and one that runs out answers no.

## What changed

- A mark carries the edge the creep wanted (`o`) and turns away only
  creeps that go on to that edge. Marks without one, which is every
  mark written before this change, turn nobody away.
- With every opening ahead marked, the marks are set aside, all but
  the one written last, and nothing is written down about the room
  the creep stands in.
- A creep never marks a room for the edge it came in by.
- The reach search gets 8,000 steps (`POCKET_SEARCH_OPS`).

## Also in this change

In a room the colony reserves, the haulers of a source are counted
for the full source also in the ticks the reservation has lapsed.
Seen live at W26S23: the count for the W27S22 source went 5, 3, 5
with the reservation, and a hauler with 1,048 ticks left was taken
apart while another was being made.

## Checks and limits

Two new tests in `test/movement/Pockets.test.ts`; the hauler count has
no test of its own. The old marks in Memory are harmless now and age
out by themselves. Not seen live.
