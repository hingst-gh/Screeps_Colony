# 0138: A home creep about to die takes no new load

## What was seen live (tick 75785700 to 75787500)
19 creeps of the home rooms died of age with 6,145 energy aboard: 11
home haulers with 4,775 (nearly a full load each), 4 roaming upgraders
with 792, 4 builders with 578. Most died on the way, not at their work.
What a creep carries when it dies falls to the ground and decays.

## Why
Nothing looked at a home creep's remaining life. A hauler with 20 ticks
left picked up a full load at a source and died walking it to the spawn.

## What changed
`CreepRunner.lastLegs`: with under 50 ticks to live (`LAST_LOAD_TICKS`)
- a home hauler takes no new load at all;
- a builder, upgrader, roaming upgrader or pioneer takes none when it
  would first have to walk to the energy. Standing beside it (an
  upgrader at its container) it still takes it and spends it.
What a creep already carries it still delivers or spends. Remote crews
keep their own rule (note 0135).

## Cost
A hauler does nothing for up to its last 50 ticks of 1,500, about 3% of
its carrying. Against that stood most of a load per hauler lost.

## Tests
`test/colony/Economy.test.ts`: over 6,000 ticks haulers die with under
30 energy aboard on average; without the rule it is about 100 in that
small room.
