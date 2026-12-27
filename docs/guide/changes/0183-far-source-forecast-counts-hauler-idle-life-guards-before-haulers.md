# 0183: Far sources are forecast with the hauler life they waste; guards before further haulers

## A far source that only broke even

Live: W29S24 works the source at 18,35 in W29S25, 91 tiles from its drop-off point, 10 of them swamp, no road, with a miner and 5 haulers. The forecast said 1.6 times its cost, just over the 1.5 a source must reach. After more than a miner's life the books said 1.0: 11,500 energy spent, 11,550 brought home, for 37% of the room's spawn time. Its miner had no gap in digging, so the cost was what differed: about 30% above the forecast.

Cause: the forecast charged each hauler place one hauler per 1,500 ticks. But a hauler stops fetching when it has too little life left for another trip, and its successor is made to take over then. What is lost is on average half a round trip, a quarter of the walk back and 30 ticks. Near home that is little. At 91 tiles it is about 280 of 1,500 ticks.

Change: the forecast now charges each hauler place 1,500 / (1,500 less that idle end) haulers. A source 20 tiles off costs under 6% more than before on paper; this one about 23% more, which puts it at about 1.4 and under the line. So W29S24 gives it up, and any colony is slower to take a source that far without a road. Sources well above the line are not affected (the nearest other one live is at 1.9).

## A guard made 175 ticks late

Live: an Invader entered W27S22 at 75815136. W26S23 ordered a guard two ticks later, but its spawn first finished an upgrader and then made two haulers, and started the guard at 75815313. The miner there got away with 100 of 1,000 hits.

Guards ranked at 60, under home haulers at 70. Change: guards rank at 75. Miners (80) and a colony's first hauler (90) still come first. A hauler that only adds to others can wait the one creep's time; an armed Invader shuts a remote room and hunts its crew.

## Tests

`test/outposts/OutpostPlan.test.ts`: "counts the end of a hauler's life it cannot use", and the three arithmetic tests updated for the new cost.
