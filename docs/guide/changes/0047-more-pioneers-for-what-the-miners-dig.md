# Change 47: enough pioneers to carry off what the miners dig

## What was seen live

After change 40 two small miners stood at each source in W29S22 and dug
about 20 energy a tick. At tick 75754166, 1,908 energy lay beside the
sources while the spawn stood full and idle: eight pioneers, the limit,
could not carry and spend it. Loose energy also rots away, a thousandth
of each pile every tick.

## Why the simulator had not shown it

The simulator moved every creep one tile a tick. In the game a
300-energy pioneer (1 WORK, 2 CARRY, 2 MOVE) walks at half speed on
plains once it is loaded, and one tile in eight ticks through swamp.

The simulator can now tire creeps as the game does (`sim.fatigue`, with
`sim.swamps` and roads counted). It is off by default so older tests
keep their timings, and on for the new test of this change and for the
experiments. With it on, the same room in the simulator showed the
same picture as live: up to 4,600 energy lying by the sources.

## The change

- `PIONEERS_MAX` 8 becomes 16.
- One extra pioneer per 150 energy lying unused, not per 250
  (`PIONEER_PER_SPARE_ENERGY`).

The limit is only reached while energy lies around; a room that keeps
up never orders the extra ones. A pioneer costs 300 energy for 1,500
ticks, 0.2 a tick.

| Live-shaped room with swamp, fatigue on | Five extensions | Most energy lying around |
|---|---|---|
| 8 pioneers, one per 250 (before) | tick 2,275 | 4,607 |
| 12 pioneers, one per 250 | tick 1,945 | 2,414 |
| 16 pioneers, one per 150 (now) | tick 1,888 | 2,414, gone by tick 1,800 |

On W29S22's real terrain with fatigue: five extensions at tick 1,726
against 1,876, level 3 at 6,825 against 6,921.

## For later

Earlier simulator timings in these notes were measured without
fatigue and are too fast by roughly a tenth. New experiments should
switch it on.
