# 0266: Two builders, and no late building, while the line is behind

From the live check at tick 75924100. The schedule of note 0263 told
rooms they were behind and let a builder draw on storage, and two
lines fell further behind all the same.

- W29S24: rise 155 hits a tick against 217 needed, behind by 176,000
  (33,000 three hours earlier), one builder.
- W26S23: rise 140 against 305, behind by 503,000. Its two builders
  put about 3,400 energy into ramparts and 4,800 into a lab in 1,200
  ticks.
- W26S21, with two builders and nothing to build: 417 a tick.

The cause is hands, not energy. A builder has five WORK parts; with
its walks to storage and along the line it raises 150 to 300 hits a
tick, and that is the whole of what the schedule asks.

Changed in `BuildProcess`:

- While the line is behind (`colony.pace.low`), and for 1,500 ticks
  after it was last seen so, the room asks for the usual two builders
  whatever storage holds. The hold keeps the second builder from being
  taken apart each time a load puts the line ahead for a while.
- While the line is behind, builders mend the whole time and leave
  late buildings alone. Before, that was 45% of each 200 ticks.

Cost: one more builder of 15 parts in W29S24, 3% of its spawn's time,
and about 3 more energy a tick into ramparts in each room that is
behind, from upgrading. Labs in W26S23 wait until its line is on
schedule.

Not covered by a test of its own beyond the builder count; the pace
has to be read live.
