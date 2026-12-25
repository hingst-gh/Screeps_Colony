# 0059 Builders for unused energy, and extensions before ramparts in quiet times

## What was seen

A replay of W29S22's real terrain (fatigue on, a one-source room on two
sides) was measured every 500 ticks around level 3. For about 2,000
ticks after the tower stood, all four containers were full at 2,000
energy, no upgrader was alive, and two builders built 2 energy a tick.
The miners dug 30 a tick into full containers.

Two rules caused it together:

- Rampart sites came before extension sites in the build order, so the
  three new extensions of level 3 waited 2,500 ticks behind 28 ramparts.
- While an extension site waits, no upgraders are ordered, so that the
  builders get the energy. But the number of builders stayed at two
  however much energy lay unused.

## What changed

- **More builders while energy lies unused** (`BuildProcess`). Before
  storage stands and with sites waiting, one more builder is ordered for
  each `BUILDER_PER_SPARE` (1,500) energy in the containers, up to
  `BUILDERS_SPARE_MAX` (5). With storage the older rule still holds:
  builders follow the stock in storage.
- **Quiet-time build order** (`BuildOrder.QUIET`). With no enemy in the
  room, no war and no siege, the order is spawn, tower, extension,
  rampart, then the rest. Under threat it is as before: spawn, rampart,
  tower, extension. A rampart that is gone during a siege is still
  rebuilt first by the fortify duty.

## Result in the simulator

Same terrain and neighbours, 15,000 ticks: level 4 at tick 13,682
instead of 14,617. Level 3 at 6,368 (was 6,257; the difference is
within the run-to-run shift of creep timing).

The same replay with a source 80 tiles away added to one near room
showed the far source does not crowd out upgrading: the spawn stood idle
40 to 80 percent of the time with 8 to 11 remote haulers.

## Not yet seen live

W29S22 is level 2. Watch at level 3: builders rise to 3 to 5 only while
containers hold more than 1,500 each time, and the extensions are
finished before the rampart line is started.
