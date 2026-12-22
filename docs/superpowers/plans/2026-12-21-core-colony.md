# Core Colony Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One owned room runs itself from a bare spawn through stage 2 (container mining, haulers, extensions, towers), takes over a room the old bot was running, and never fires on a player who has not attacked.

**Architecture:** Each concern is a process under `ColonyProcess`. Processes decide and write tasks into creep memory; `CreepRunner`, a kernel act hook, carries tasks out every tick. Decisions that can be made from plain data (bodies, stage, spawn choice, hauling matches, placement, tower targets, hostile acts) are pure functions with tests; the processes are thin glue around them.

**Tech Stack:** As the kernel plan. **Spec:** `docs/superpowers/specs/2026-12-21-screeps-bot-design.md` sections 5.4, 6, 7.2, 8.1 to 8.3 (minimal gate), 9, 12 step 2.

## Global Constraints

- All kernel plan constraints.
- Process labels end with the room name so they are unique across colonies: `Spawn W24S27`.
- A colony reads only `Memory.colonies[room]`, `Memory.players` and its own creeps.
- Towers and safe mode ask `Conduct.mayTarget`; nothing else decides who is hostile.
- Players are fired on only after a logged hostile act; NPC `Invader` and `Source Keeper` always; NPC `Screeps` never.

## Review Focus

1. Takeover: creeps with no memory (old bot's, after the wipe) are adopted by body shape, not left idle.
2. Total loss of workers: with no creep able to carry energy, the spawn makes a pioneer from whatever energy it has (minimum 200).
3. A task whose target vanished (structure destroyed, pile picked up, site finished) is cleared, not retried forever.
4. Two creeps sent to the same small pile or the same nearly full extension: reservations stop the second one.
5. Armed stranger in the room who has not attacked: towers hold fire; after one logged attack on our property they fire.

---

### Task 1: Bodies, roles, tasks, CreepRunner
Files: `src/creeps/Bodies.ts`, `Roles.ts`, `Task.ts`, `CreepRunner.ts`, `src/world/RoomView.ts`, `types/memory.d.ts`; tests `test/creeps/*.test.ts`.
- `Bodies.build(kind: "worker" | "miner" | "hauler", energy: number): BodyPartConstant[]` (empty when energy is under the minimum: 200, 250, 150). Worker: `[WORK, CARRY, MOVE]` x1..5. Miner: 2 to 5 WORK + 1 MOVE, plus 2 more MOVE from 650. Hauler: `[CARRY, CARRY, MOVE]` x1..8.
- `Roles.forBody(parts: BodyPartConstant[]): Role`: no WORK and has CARRY: hauler; WORK and no CARRY: miner; WORK and CARRY: pioneer; otherwise `idle`.
- `TaskMemory { t: "harvest" | "mine" | "pickup" | "withdraw" | "transfer" | "build" | "repair" | "upgrade"; id: string; x?: number; y?: number }`.
- `CreepRunner.runAll(): void` runs each creep's task and deletes the task when it is finished or its target is gone.
- `RoomView.of(room)`: per-tick cached finds, plus `reserved(id)` and `incoming(id)` computed from creeps' current tasks and added to by `claim(id, amount)` / `promise(id, amount)`.
- [ ] Tests for bodies at 150, 200, 300, 550, 650, 800, 1300 energy and for `forBody`.

### Task 2: Stages and spawning
Files: `src/config/Stages.ts`, `src/colony/ColonyMemory.ts`, `src/colony/SpawnChoice.ts`, `src/processes/colony/StageProcess.ts`, `SpawnProcess.ts`; tests.
- `Stages.compute({ level, energyCapacity, hasStorage, hasTerminal }): 1..5`: 5 at level 8, 4 with a terminal, 3 with a storage, 2 from level 2 with capacity 550 or more, else 1.
- `SpawnRequest { key, role, want, priority, kind, memory?, by, reason, tick }`; `ColonyMemory.request(room, req)`; requests not refreshed for 50 ticks are dropped.
- `SpawnChoice.pick(requests, alive: Record<key, number>, energy, capacity, waited): { request, body } | { waitFor: request } | null`. Highest priority shortfall first. Wait for a full-size body unless priority is 90 or more, or it has waited 150 ticks.
- Emergency: no living pioneer or hauler means a pioneer request at priority 100.
- [ ] Tests for each rule.

### Task 3: Pioneers, mining, hauling
Files: `src/creeps/WorkerDuties.ts`, `src/hauling/Matcher.ts`, `src/processes/colony/PioneerProcess.ts`, `MiningProcess.ts`, `HaulingProcess.ts`; tests.
- `WorkerDuties.assign(creep, view, duties: Duty[], opts)`: with no energy, fetch it (pile, tombstone, ruin, container, storage, then harvest if allowed); with energy, the first duty that has work: `fill`, `guard`, `tower`, `build`, `repair`, `upgrade`.
- `Matcher.pickSupply(hauler, supplies)` and `Matcher.pickDemand(hauler, demands)` over plain data, honouring reserved and incoming amounts.
- Pioneer want: stage 1, one per free tile beside each source (at most 3 per source) plus 1, capped at 8; stage 2 and later, 0.
- Miner: one per source from stage 2, body `miner`, sits on the source's container.
- Haulers: stage 2 and later, 2 (1 while capacity is under 400).
- [ ] Tests for the matcher and duty order.

### Task 4: Building, layout, upgrading
Files: `src/layout/Placement.ts`, `src/processes/colony/BuildProcess.ts`, `UpgradeProcess.ts`; tests.
- `Placement.extensionSpots(anchor, isFree, count)`: checkerboard tiles 2 to 8 away from the spawn, nearest first. `Placement.containerSpot(source, anchor, isFree)`: free tile beside the source nearest the spawn.
- At most 3 construction sites of ours at once. Order: source containers (stage 2), extensions up to the level's allowance, towers up to the allowance.
- Builders: 2 while sites exist (1 under 400 capacity), else 0. Upgraders from stage 2: 1, plus 1 per 1,500 spare energy waiting in containers, up to 4.
- [ ] Tests for placement.

### Task 5: Defense and the conduct gate
Files: `src/conduct/HostileActs.ts`, `src/conduct/Conduct.ts`, `src/defense/TowerPlan.ts`, `src/processes/colony/DefenseProcess.ts`; tests.
- `HostileActs.fromEvents(events, resolve)`: an attack event whose attacker belongs to another player and whose target is ours, or an attack on our controller, yields `{ player, what }`. Hit-back events are ignored.
- `Conduct.record(player, room, what)` marks the player hostile for 1,500 ticks from the latest act. `Conduct.mayTarget(owner): boolean`.
- `TowerPlan.choose(towers, hostiles, damagedFriends, repairables)`: attack the allowed hostile nearest any tower; else heal; else repair when the tower holds more than 500 energy.
- Safe mode when an allowed hostile is present and a spawn or tower is under half health.
- [ ] Tests for each (Review Focus 5).

### Task 6: Takeover, console, guide
Files: `src/creeps/Adoption.ts`, `ColonyProcess.ts`, `Explain.ts`, `registerAll.ts`, `main.ts`, docs.
- Creeps with no `colony` in memory are given one (the owned room they stand in, else the first) and a role from their body.
- Console: `why(creepName)`, `players()`, `forgive(name)`, `stages()`.
- Update `how-it-works.md`, `process-workflow.md`; add `changes/0002-core-colony.md`.
