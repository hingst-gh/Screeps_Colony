# Process workflow

What starts what, and in what order things happen. Updated whenever a pull
request adds or changes a process. Solid boxes exist today; dashed boxes
are planned in the design and not built yet.

## The process tree

```mermaid
flowchart TD
  K([Kernel]) --> E[Empire<br/>critical, every 10 ticks]
  E -->|one per owned room| C[Colony ROOM<br/>critical]

  E --> I[Intel<br/>low, every 10 ticks]
  E -.-> OA[Shifting outposts between colonies]:::planned
  E -.-> CX[Contract exchange]:::planned
  E --> X[Expansion<br/>low]
  E --> CD[Conduct<br/>low, every 10 ticks]

  C --> DE[Defense<br/>critical]
  C --> SP[Spawn<br/>critical]
  C --> PI[Pioneers<br/>critical]
  C -->|one per source| MI[Mining A, B<br/>high]
  C --> HA[Hauling<br/>high]
  C --> BU[Build<br/>normal]
  C --> UP[Upgrade<br/>normal]
  C --> ST[Stage<br/>normal, every 10 ticks]
  C --> SC[Scout<br/>low]
  C --> OB[Observer<br/>low, from level 8]
  C --> OP[Outposts<br/>normal]
  C --> RS[Reserve<br/>normal]
  C --> GU[Guard<br/>high]
  C --> KE[Keepers<br/>high, idle until a keeper room is worked]
  C --> SH[Strongholds<br/>low, idle below level 6 and while no stronghold is near]
  C --> LI[Links<br/>high]
  C --> NU[Nukes<br/>low]
  C --> WA[Walls<br/>low, every 20 ticks]
  C --> GA[Gates<br/>normal, every 3 ticks; every tick with a league creep in the room]

  classDef planned stroke-dasharray: 5 5,color:#888
```

| Process | Started by | Priority | Runs | Job |
|---|---|---|---|---|
| Empire | the kernel, on the first tick | critical | every 10 ticks | Start a Colony for each owned room, stop it when the room is lost. Send stray creeps outside owned rooms to the nearest colony. |
| Colony ROOM | Empire | critical | every tick | Keep the room's processes below running; adopt stray creeps in the room. |
| Conduct | Empire | low | every 10 ticks | Count each visiting player's peaceful time in owned rooms; make them cooperative when they have earned it. |
| Intel | Empire | low | every 10 ticks | Note what is visible in rooms we do not own; drop notes older than 150,000 ticks. |
| Habits | Empire | low | every tick | Tallies how the fighting creeps of players who attacked us behave near ours (stand, close in, back off, run when hurt). Fights are played ahead with that record. |
| Expansion | Empire | low | every tick | While the account may own another room: choose it, order and direct the claimer, order settlers for young colonies. |
| Share | Empire | low | every 100 ticks | With two or more terminals: order sends of base minerals and energy between our rooms; each room's Trade carries its order out. |
| Operators | Empire | normal | every tick, only once a power creep exists (sleeps 100 without one) | Spawn each of our power creeps at its home room's power spawn, renew it, make ops and use its powers on the room. Never creates or upgrades one: that is the owner's console step. |
| Scout ROOM | Colony | low | every tick | Send one cheap creep to look at the rooms the colony has a use for, then, from level 2, round every room within 5 (the wide sweep). No room is left out; risky ones are looked at seldom. |
| Observer ROOM | Colony | low | every tick once an observer stands, else every 100 | Point the observer at the room within 7 not seen for longest, every 10 ticks, and note what it shows. Rooms asked for by other code come first. |
| Outposts ROOM | Colony | normal | every tick | Choose remote sources by forecast return from every room on record, next door or further; order and direct remote miners and haulers, call them home from danger. |
| Reserve ROOM | Colony | normal | every tick | Order a reserver when a planned room's reservation runs low; direct reservers. |
| Guard ROOM | Colony | high | every tick | Order guards against Invader creeps and weak Invader cores next door and wherever we dig, and ranged guards against a hostile player's raiders where we dig; send squad creeps by the labs first when a boosted squad was chosen; direct their fight; count a fight as lost when a close fighter cannot reach its target and is being worn down. |
| Links ROOM | Colony | high | every tick | Send energy from the sources' links to the controller's link or to the link beside storage, and from the link beside storage to the controller's link. |
| Walls ROOM | Colony | low | every 20 ticks | Plan the rampart line around the base and place its sites, a few at a time. Then choose which sources are brought inside with further ramparts, and place those once the line stands. From level 5, plan ramparts on two of every three tiles in front of the line, and place them once the line stands at four fifths of its goal. |
| Gates ROOM | Colony | normal | every 3 ticks; every tick while a league creep is in the room | Make ramparts of the line public for league creeps while no other player's creep is in the room; shut any other public rampart. The main loop shuts every gate not renewed, at the start and end of each tick. |
| Minerals ROOM | Colony | low | every tick | Decide whether the mineral is dug, order its one miner and direct it. |
| Labs ROOM | Colony | low | every tick (sleeps 50 without labs) | Choose which compound the labs make, run the reaction, keep labs ready for creeps waiting for a boost. |
| Nukes ROOM | Colony | low | every 50 ticks; every tick while a nuke is on its way | Look for nukes on their way, tell the owner, and have ramparts raised over the spawn, storage, terminal, towers and other key buildings in their reach. |
| Trade ROOM | Colony | low | every tick | Choose what the factory makes, direct the keeper between storage, terminal, labs, factory, power spawn and nuker; sell surplus and buy lab minerals on the market within its price and credit limits. |
| Deposits ROOM | Colony | low | every tick | Choose a deposit in the highway rooms nearby, order one harvester and direct it. |
| Bank ROOM | Colony | normal | every tick (sleeps 50 below level 8) | Choose a power bank worth its creeps, order attacker and healer pairs and carriers, direct them, bring the power to storage. |
| Strongholds ROOM | Colony | low | every tick (looks every 25; idle below level 6) | Weigh each Invader stronghold within 4 rooms: ignore it, wait for it to collapse, or attack it (levels 1 to 3) when loot and freed room income are 1.5 times the squad's cost; order and direct that squad and bring the loot home. |
| Power ROOM | Colony | low | every tick (sleeps 100 without a power spawn) | Process one power and 50 energy in the power spawn while storage can spare it. |
| Defense ROOM | Colony | critical | every tick | Record hostile acts and staging, rate the threat (a force waiting over the border included), mark siege and war for the other processes, direct towers, move workers away, order close-combat and ranged defenders by the force sighted and post them on the ramparts (they walk only behind the wall), safe mode. |
| Spawn ROOM | Colony | critical | every tick | Make the most important missing creep. |
| Pioneers ROOM | Colony | critical | every tick | Direct pioneers; order them in stage 1, fewer where miners hold the digging tiles and more while energy lies unused. |
| Mining ROOM A, B | Colony | high | every tick | Keep one miner on the source (stage 2). |
| Hauling ROOM | Colony | high | every tick | Size the hauler fleet; hand out contracts. |
| Build ROOM | Colony | normal | every tick, plans every 25 | Place sites, roads last; direct builders. |
| Upgrade ROOM | Colony | normal | every tick | Direct and size upgraders; at level 8 one upgrader at the game's limit of 15 a tick. |
| Stage ROOM | Colony | normal | every 10 ticks | Work out the colony's stage. |

## How the colony's processes work together

Processes do not call each other. They leave notes in the colony's section
of Memory and in creep memory, and the next process reads them.

```mermaid
flowchart LR
  ST[Stage] -- stage number --> M[(Colony memory)]
  M -- stage --> PI[Pioneers] & MI[Mining] & HA[Hauling] & BU[Build] & UP[Upgrade]
  PI & MI & HA & BU & UP -- spawn wishes --> M
  M -- wishes --> SP[Spawn]
  SP -- new creeps --> CR((Creeps))
  DE[Defense] -- threat level --> M
  M -- threat --> HA
  DE -- hostile acts, staging --> CO[(Conduct: player records)]
  CO -- may I attack this creep here? --> DE
  CDP[Conduct process] -- peaceful time --> CO
  DE -- defender wish --> M
  DE -- flee and attack tasks --> CR
  PI & MI & HA & BU & UP -- tasks --> CR
  CR -- carried out by --> RUN[Creep runner<br/>end of every tick]
```

## How a remote source is chosen and worked

The choosing below runs every 10 ticks (`REMOTE_JUDGE_TICKS`), or at once when the number of sources wanted, the spawn's size, the list of worked sources or danger in a worked room changes. In the ticks between, the last answer stands; wishes for crews and the creeps' orders are still made every tick.

```mermaid
flowchart TD
  A[Outposts: own sources fewer<br/>than the income aimed for?] -- no --> Z[Nothing to do]
  A -- yes --> B[Scout visits neighbouring rooms<br/>not seen recently]
  B --> C[(Intel: notes per room)]
  C --> D{Room allowed?<br/>not owned or reserved by others,<br/>no Source Keepers, nobody at work,<br/>no recent danger}
  D -- no --> R[Reason shown in explain]
  D -- yes --> E{Pays? with a container and no road,<br/>energy home is 1.5 times crew cost<br/>plus container upkeep}
  E -- no --> R
  E -- yes --> F[Nearest sources chosen]
  F --> S{Nearer sources fully crewed, and no extension<br/>cheaper to finish than the creeps still missing?}
  S -- no --> W[Wait. Reason shown in explain]
  S -- yes --> O[1 miner and its haulers ordered]
  O --> M[Remote miner digs,<br/>energy falls beside it]
  M --> G[Remote haulers carry it to the<br/>drop-off point: storage, or the<br/>container beside the storage spot]
  G --> M
  G -- armed enemy seen --> H[All come home.<br/>Room avoided 500 ticks]
  H --> D
```

## Whether a remote source gets a road

```mermaid
flowchart TD
  A[Source in use, route known] --> B[Return without road:<br/>crew + container upkeep]
  A --> C[Return with road: faster trips, fewer haulers,<br/>a WORK hauler, road upkeep. No building cost]
  B --> G1{Gate 1: with road, to the nearest tenth,<br/>not lower than without?}
  C --> G1
  G1 -- no --> N[No road. Reason and both returns in explain]
  G1 -- yes --> G2[Gate 2: energy left to build ÷ net gain per tick<br/>= payback time]
  G2 --> L{Repaid within 100,000 ticks?}
  L -- no, or no gain --> WAIT[Wait; worked out again as the room grows]
  L -- yes --> O[Quickest payback first]
  O --> R[One road at a time, from stage 2:<br/>3 sites at a time from the drop-off point outward]
  R --> H[Home part: builders. Outside: the hauler with a WORK part]
  H --> D[Finished: crew sized for the faster trip]
```

## What gets built, in order

```mermaid
flowchart TD
  A[Build plans every 25 ticks] --> B[Containers at sources and controller,<br/>drop-off container, ramparts]
  B --> C[A tower as soon as allowed,<br/>then extensions, 3 sites at a time]
  C --> D{Stage 2, and everything this<br/>level allows is standing?}
  D -- no --> W[Roads wait. Reason in explain]
  D -- yes --> E[Road routes from the drop-off point:<br/>spawn, sources, controller]
  E --> F[Next 3 missing tiles,<br/>nearest the centre first]
  F --> G[Builders build; builders and<br/>towers mend worn roads]
```

## Energy flow by stage

```mermaid
flowchart LR
  subgraph S1[Stage 1 Bootstrap]
    A1[Source] -- small miners dig, pioneers dig beside them --> P1[Piles by the source]
    P1 -- pioneer carries --> B1[Spawn and extensions]
    P1 -- pioneer --> C1[Construction sites]
    P1 -- pioneer --> D1[Controller]
  end
  subgraph S2[Stage 2 Foundation]
    A2[Source] -- miner digs --> B2[Source container]
    B2 -- hauler --> C2[Spawn and extensions]
    B2 -- hauler --> T2[Towers]
    B2 -- hauler --> D2[Controller container]
    D2 -- upgrader --> E2[Controller]
    B2 -- builder fetches --> F2[Construction sites]
  end
```

Hauler delivery order: towers when under threat, spawn and extensions,
towers, the controller container, storage.

## A colony's life

```mermaid
flowchart TD
  A[Bare spawn] --> B[Emergency wish: 1 pioneer]
  B --> C[Stage 1: two pioneers, then small miners.<br/>Pioneers fill spawn, upgrade to level 2,<br/>build 5 extensions]
  C --> D{Level 2 and<br/>550 capacity?}
  D -- yes --> E[Stage 2: miners, haulers ordered.<br/>Containers placed at sources]
  E --> F[Controller container placed.<br/>Upgraders switch to heavy bodies]
  F --> G[More extensions and towers<br/>as controller level allows]
  G --> H[Stage 3 when storage stands:<br/>storage is the drop-off point<br/>and holds a 10,000 reserve]
  E -. all carriers lost .-> B
  D -. extensions destroyed .-> C
  classDef planned stroke-dasharray: 5 5,color:#888
```

## How a new colony is founded

```mermaid
flowchart TD
  A{Owns fewer rooms than<br/>Global Control Level?} -- no --> Z[Nothing sought]
  A -- yes --> B{A colony at level 4<br/>with 1,300 capacity,<br/>and none being raised?}
  B -- no --> Z
  B -- yes --> C[Scouts look 2 rooms out]
  C --> D[Rule rooms out, score the rest]
  D --> E[Claimer from the nearest strong colony]
  E --> F[Room claimed: its own Colony process starts]
  F --> G[Build places the first spawn site]
  G --> H[3 settlers from the founding colony<br/>harvest, build the spawn, upgrade]
  H --> I[Spawn stands: the room makes its own creeps]
  I --> J{550 spawn capacity?}
  J -- no --> H
  J -- yes --> K[Settlers stop. Next room may be chosen]
  E -. not ours after 3,000 ticks .-> L[Room left alone for 3,000 ticks]
```

## One tick, step by step

```mermaid
flowchart TD
  A[Tick starts] --> B{Memory layout<br/>matches this code?}
  B -- no --> B2[Wipe Memory, start fresh]
  B -- yes --> D
  B2 --> D[Remove saved processes<br/>whose type no longer exists]
  D --> R[Make sure the root process exists]
  R --> O[Order processes:<br/>critical, high, normal, low,<br/>longest-waiting first]
  O --> N{Next process}
  N -- asleep --> N
  N -- CPU too tight<br/>for its level --> S[Skip, count the skip]
  S --> N
  N -- run --> P[Run it inside a safety net,<br/>measure its CPU]
  P -- threw an error --> Q[Log, count the crash.<br/>3 in a row: restart it clean<br/>and email the owner]
  P --> N
  Q --> N
  N -- none left --> H[Always-run work:<br/>creep runner performs every creep's task]
  H --> M[Walking: every creep that asked to be<br/>somewhere takes one step, settled together]
  M --> G[Every 200 ticks:<br/>forget dead creeps]
  G --> Z[Tick ends]
```

## Life of a process

```mermaid
stateDiagram-v2
  [*] --> Ready: parent calls ensureChild
  Ready --> Running: scheduler picks it
  Running --> Ready: finished its turn
  Running --> Sleeping: called sleep(n)
  Sleeping --> Ready: n ticks passed
  Ready --> Ready: skipped, CPU short
  Running --> Crashed: threw an error
  Crashed --> Ready: tries again next turn
  Crashed --> Ready: 3 in a row, restarted clean
  Ready --> [*]: parent removed it, or its type left the code
```
