# Change note 10: what the spawn is used for, against what it earns

## What you asked for

A way to prioritize the queue and to track utilization per job, so you
can see how mining a remote source weighs on the spawn compared with what
it brings in, and how much of the spawn the room needs just to keep
running.

## What this adds

**Books per job.** Every creep the spawn makes is booked to the job it
serves: its spawn time (3 ticks per body part) and its energy cost. Each
remote source is a job of its own. What its haulers hand in at home is
booked to it, and what is dug from the room's own sources is booked as
home income. The books cover about one creep lifetime.

**A report.** `usage()` on the console, or `usage("W24S27")` for one
colony. An example from the simulation, a one-source room with two
sources next door:

```
Spawn use in W24S27 (1 spawn, bodies for 550 energy)
Planned: keeping every standing wish filled takes 26% of the spawn's time.
  Upkeep (pioneers, miners, haulers) 13%, growth (builders, upgraders) 2%,
  remote work 11%, defense 0%. The plan may reach 70%; the rest is margin.
Measured over the last 1998 ticks: the spawn was busy 20% of the time and
  idle or waiting the rest.
Energy in: 11606 from this room's sources (5.8 per tick) and 12891 brought
  home from other rooms (6.5 per tick). Creeps cost 7650 (3.8 per tick),
  31% of what came in.
  remote source at 30,40 in W23S27: 8 made, 8% of spawn time, 3000 energy;
    brought home 6156, net +3156, 19.1 energy per spawn tick, 2.1 times
    its cost so far (forecast 2.4)
Keeping the room running took 6% of spawn time and 1.4 energy per tick.
```

**A rule for the queue.** Priorities already put upkeep above remote
work. New: the standing wishes may plan for at most 70% of the spawn's
time (`SPAWN_BUSY_MAX`). A remote source whose crew would not fit is not
crewed, and `explain("Outposts <room>")` says so. This protects the
room's own upkeep when bodies get big and sources many.

**Remote sources compete on return.** Candidate sources used to be taken
nearest first. They are now ranked by forecast net return on whichever is
scarcer. While making creeps eats a bigger share of the energy income
than the spawn's plan is full, energy is scarce and the ranking is energy
brought home per energy spent on the crew. Otherwise spawn time is scarce
and the ranking is net energy per tick of spawn time. A source already
worked is kept, so the choice does not flip back and forth.
`explain("Outposts <room>")` says which of the two applies and shows both
figures for every source.

## What it shows about your room today

With 300 capacity, bodies are small and the spawn is mostly idle, so
spawn time is not what limits you now. Energy is. The 70% rule will not
hold anything back yet; the report is the useful part today.

## Where to change it

- `SPAWN_BUSY_MAX`, `LEDGER_PERIOD_TICKS`, `LEDGER_PERIODS` in
  `src/config/Tuning.ts`.
- Which jobs count as upkeep: `SpawnLedger.group`.
- The wording of the report: `src/colony/SpawnReport.ts`.

## Limits and ideas

- Only remote sources compete on return. Builders and upgraders keep
  their fixed priorities, because their gain (a finished structure, a
  controller level) is not counted in energy.
- The ranking uses the forecast, not the measured return. Measured
  figures are shown next to the forecast but do not yet change which
  sources are used. A natural next step is to drop a source whose
  measured return stays under 1.5 for a full creep lifetime.
- "Times its cost so far" starts low for a new source, because creeps are
  paid for at once and earn over their whole life.
- What a remote hauler hands in is counted when its load gets smaller
  inside the home room. Energy it drops on the ground counts, although
  some of that decays before it is used.
- Pioneers are all counted as upkeep, including the extra ones made to
  spend spare energy.
- The books add a small fixed amount to Memory per colony and no
  noticeable CPU.
- Tested by 6 rule tests and one whole-room simulation. Not yet seen on
  the live server.
