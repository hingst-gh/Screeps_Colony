# 0209: Remote sources judged every ten ticks, and two sums remembered

## What was seen

The account from change 0204, read live on December 28 at ticks 75829250 and 75829508 (four colonies, all level 5): 45.6 and 45.8 CPU a tick of 60. With a fifth of the limit kept free the bot may spend 48, and a colony costs about 10, so no fifth room fits.

By kind of process: outposts 10.0 to 10.6, hauling 4.6, scouting 2.5, defense 2.1, upgrading 1.5, expansion 0.7.

Inside the outposts process, per tick over the four colonies:

| Step | CPU |
| --- | --- |
| Chosen sources, roads, reserving | 3.2 to 3.5 |
| Judging candidates | 2.9 to 3.0 |
| Bodies and counts | 1.3 to 1.4 |
| Wishes and sites | 1.1 |
| Directing creeps | 0.6 to 0.8 |
| Paving | 0.3 to 0.4 |
| Crew counts and lending | 0.4 |

So about 6.3 of the 10 went into working out, every tick, which sources pay and what road each would get. Those answers rest on distances, source sizes and the spawn's size, which change over hundreds of ticks.

Two more sums were made afresh far more often than needed:

- **Bodies.** The body for a kind of creep at a given energy was built from nothing at every call: every wish, every forecast, several times a tick per colony.
- **The reach for a new colony.** The rooms within claiming range were kept for 50 ticks only while the owner had named a room. With none named, as now, every scout process worked it out for every colony every tick (about 20 searches a tick), and the expansion process again.

## What changed

- **The judging stands for 10 ticks** (`REMOTE_JUDGE_TICKS`). Candidates, the sources chosen, their roads and the reserving are kept in the heap per colony. They are worked out again at once when something they rest on changes: the number of sources wanted, the spawn's energy capacity, storage or the drop-off point, the list of sources worked, or a worked room turning unsafe or safe. While routes to far sources are still being searched (two a tick), nothing is kept. The colonies' first judgings are dated apart, so they do not all fall in the same tick.
- **Every tick as before:** wishes for miners, haulers and reservers, containers and road sites, crews lent between sources, the creeps' orders, holding crews back from an unsafe room.
- **Bodies are remembered** by kind, energy and the options asked for. Each caller gets its own copy.
- **The reach is kept for 50 ticks** with or without a named room.
- **Hauling and defense time their steps** for `cpu()`, for the next cut. No change in what they do.

## What it costs

A source that stops paying, or a better one that turns up, is acted on up to 10 ticks later. A crew lives 1,500 ticks and a switch is held back for far longer than that by the existing rules, so nothing is lost.

## Expected

About 6 CPU a tick less in the outposts process, and most of scouting's 2.5. To be read live with `cpu()` after 300 ticks.

## Files

- `src/processes/colony/OutpostsProcess.ts`: `judged`, the kept plan
- `src/config/Tuning.ts`: `REMOTE_JUDGE_TICKS`
- `src/creeps/Bodies.ts`: `made`, `build` wraps `make`
- `src/processes/empire/ExpansionProcess.ts`: `reachOf` keeps the plain reach
- `src/processes/colony/HaulingProcess.ts`, `DefenseProcess.ts`: laps
- `test/colony/Outposts.test.ts`: one test; `test/helpers/sim.ts` clears the three stores
