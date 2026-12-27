# 0162: Guard and scout no longer bounce on a border

## What the owner saw

"Seems to be some room bouncing happening with the defender and a
scout", in the home room. Read live at ticks 75796927 to 75796977: a
guard changed room every tick between 43,49 in W29S22 and 43,0 in
W29S23, a scout every tick or two between 35,49 and 35,0. An Invader
stood still at 35,4 in W29S23.

## The guard

W29S23's northern border has two openings, x 34 to 39 and x 42 to 46,
with rock between them that reaches nine tiles down. The guard walked
toward the controller in the south-east and came in by the eastern
one. Once in the room it fights, and the fight walked with the game's
own `moveTo` without a room limit. The search found the shortest way
to the Invader: out over the border, along our side, in again by the
western opening. On a border tile "out" is not a step, so the guard
gave no move, the game carried it out, and at home its travel task
(which lets a creep on the right border be carried over) sent it back.
It was unhurt, without fatigue, and had 200 ticks of life left.

Now every walk of the fight is searched in the guard's room alone
(`maxRooms: 1`). In the replay the guard goes round the rock inside
the room and reaches the Invader in 16 ticks. The Source Keeper
hunters' fighting walks got the same limit, as they had the same gap.

## The scout

When harvesters are kept out of a room for armed enemies, a scout is
sent to see whether it is clear. Within five tiles of an armed creep it
steps back home. But at home the next tick it was simply told to look
again, so it crossed the border about every other tick for as long as
the Invader lived (about 1,500 ticks at worst).

Now it waits at home after stepping back: until the Invaders it saw
have died of age, but at least `CHECK_BACK_MIN_TICKS` 20 and at most
`LOOKOUT_RETRY_TICKS` 100. For a player's creeps it is 100. It also
steps off the border tile while it waits. The room opens as before
when a guard sees it clear.

## Checks and limits

`test/defense/BorderBounce.test.ts` replays the live ground: without
the change the guard crossed every tick and the scout about 300 times
in 320 ticks; with it 0 and at most 8. The defenders at home and the
power bank crews still use the game's `moveTo` in places; they were
not seen bouncing and are unchanged. Not seen live yet.
