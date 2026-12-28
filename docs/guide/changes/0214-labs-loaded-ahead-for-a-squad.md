# 0214: Labs loaded ahead for a whole squad

## What was seen

The first boosted practice siege in the Sim Lab (level 8 home, 10 empty labs, 10,000 of every compound in the terminal). The siege chose tier 1 for seven creeps and asked for five compounds. The labs are stocked only for creeps that are already asking, so the keeper started on the first compound when the first creep arrived. In 300 ticks one compound reached five creeps, a second sat in a lab without energy, and three never reached a lab. A request is given up after 300 ticks, so the siege stopped with "the labs could not boost" and no creep left home.

## What changed

Whoever plans a squad can tell the labs the whole need when the squad is decided on, hundreds of ticks before its first creep is made.

- `LabBoosts.prepare(room, compounds, until)`: the total of each compound for all the creeps, and the tick after which the labs are let go. It answers false, and holds nothing, when the room cannot boost or does not hold it all. Calling again replaces the earlier need.
- The labs are assigned and stocked for it exactly as for a waiting creep: the compound, and the energy to apply it. A lab holds 3,000 of a compound; a larger need is topped up as creeps take theirs.
- Each creep still asks with `boost` as before. What it takes comes off the hold, so the labs are not refilled for creeps already served.
- `LabBoosts.prepared(room)` says whether all of it stands in the labs. `LabBoosts.release(room)` lets the labs go when the squad is called off.
- The hold ends by itself at `until`, and never later than 1,500 ticks after the asking (`LAB_PREPARE_HOLD_TICKS`).

The siege code reaches these through its `BoostService` door, as optional calls. Nothing calls them yet: the siege thread adds the call where a squad is decided.

## What it costs

While the hold stands, the labs it takes make no compounds. That is the same delay a boost always meant, now for the time the squad takes to be made instead of 300 ticks.

## Files

- `src/labs/LabBoosts.ts`: `prepare`, `prepared`, `release`; `boost` takes its part off the hold; `tidy` ends a lapsed hold
- `src/labs/LabDesk.ts`: the hold counts as wanted
- `src/siege/SiegeBoosts.ts`: three optional calls on `BoostService`
- `src/processes/registerAll.ts`, `types/memory.d.ts` (`prep`), `src/config/Tuning.ts`
- `test/labs/Labs.test.ts`: the boost test goes on through a prepared boost

Built ahead: no labs stand live yet.
