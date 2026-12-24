# Change 51: labs, compounds and boosting creeps

Built ahead, for controller level 6. Not seen live yet; see "Built
ahead, not yet seen live" in `how-it-works.md`.

## What labs are for

A lab holds one mineral or compound. Two labs holding reagents let any
third lab within two tiles of both turn them into a new compound, 5
units at a time. The compounds at the end of each chain boost a creep's
parts: a lab beside the creep spends 30 of the compound and 20 energy
on each part. A fully boosted healer heals four times as much; a fully
boosted TOUGH part takes 30% of the damage.

## Where they stand

One 4 by 4 block near storage (`LabPlan.STAMP`): ten labs, every one
within two tiles of the two in the middle, and a lane of four tiles
left open across it so the keeper touches every lab. The ground is set
aside as soon as storage stands, so extensions and roads stay off it.
Labs are built in a fixed order, the two feeders first: 3 at level 6,
6 at level 7, 10 at level 8. The rampart line is drawn around the
block.

## What they make

`LabProcess` (new, one per colony, low priority) picks a reaction:

- Goals are the boost compounds in `LAB_GOALS`, healing and armour
  first, each up to 3,000 (`LAB_GOAL_AMOUNT`).
- For the first goal the room is short of, it makes the goal itself if
  both reagents are there, otherwise whichever part of the chain is
  missing and can be made (`LabPlan.next`).
- A reaction is kept until the goal is met or a reagent runs out, so
  the feeders are not emptied and refilled for nothing.
- Minerals are never bought. A room makes what its own mineral and what
  it is sent allow. Sending minerals between our rooms by terminal is
  the next piece; until then a room with one mineral can make little.

## Who carries

The keeper, the small carrier that already serves the terminal and the
factory (`TradeProcess`). `LabPlan.jobs` lists its moves, most pressing
first: stock a lab that a creep waits at, load the feeders, empty an
output lab at 1,000 or when it holds the wrong thing. A keeper is now
ordered as soon as labs have a move waiting, also without a terminal.

## Boosting

`LabBoosts` is the door other code uses, and the siege code's
`SiegeBoosts.service` is set to it:

- `ready(room)`: the room is ours, has storage and a lab, and is not
  under attack.
- `boost(creep, compounds)`: called every tick. The request is written
  to the colony's memory; a lab is set aside for each compound (output
  labs first, the newest first, so reactions lose least), the keeper
  stocks it, the creep walks there and is boosted. Answers "working",
  then "done". Answers "failed" at once when the room does not hold
  the compounds, and after 300 ticks (`LAB_BOOST_HOLD_TICKS`) if it
  could not be done: that is the most a boost may hold the labs back
  from other work.
- `unboost(creep)`: takes the boosts off at a lab, which drops half the
  compounds as a pile.

## Known limits

- The keeper does not yet pick up the pile an unboost leaves.
- No boosting while the room is under attack: the keeper is not
  ordered then. Boosted defenders need that changed.
- The simulator's stores hold energy only. The keeper's lab moves are
  tested as a plan (`test/labs/LabPlan.test.ts`), and the reaction and
  the boost with labs dressed by hand (`test/labs/Labs.test.ts`); no
  test carries a mineral from storage to a lab.

## Settings

`LAB_GOALS`, `LAB_GOAL_AMOUNT` 3,000, `LAB_MIN_REAGENT` 100,
`LAB_FEEDER_LOW` 100, `LAB_BATCH` 1,000, `LAB_UNLOAD_AT` 1,000,
`LAB_REPLAN_TICKS` 500, `LAB_BLOCK_RANGE` 8, `LAB_BOOST_HOLD_TICKS`
300, `LAB_UNBOOST_LAST_TICKS` 20.

## Memory

Two optional fields on a colony: `labs` (the block's top-left tile and
the reaction being made) and `boosts` (creeps waiting for a boost).
