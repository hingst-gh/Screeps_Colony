# Process workflow

What starts what, and in what order things happen. Updated whenever a pull
request adds or changes a process. Solid boxes exist today; dashed boxes
are planned in the design and not built yet.

## The process tree

```mermaid
flowchart TD
  K([Kernel]) --> E[Empire<br/>critical, every 10 ticks]
  E -->|one per owned room| C[Colony ROOM<br/>critical, every tick]

  E -.-> I[Intel and Scout]:::planned
  E -.-> OA[Outpost assignment]:::planned
  E -.-> CX[Contract exchange]:::planned
  E -.-> X[Expansion]:::planned
  E -.-> CD[Conduct]:::planned

  C -.-> ST[Stage]:::planned
  C -.-> SP[Spawn]:::planned
  C -.-> MI[Mining, one per source]:::planned
  C -.-> HA[Hauling and contracts]:::planned
  C -.-> BU[Build and Layout]:::planned
  C -.-> UP[Upgrade]:::planned
  C -.-> DE[Defense]:::planned
  C -.-> OP[Outpost, one per harvesting room]:::planned

  classDef planned stroke-dasharray: 5 5,color:#888
```

| Process | Started by | Priority | Runs | Job today |
|---|---|---|---|---|
| Empire | the kernel, on the first tick | critical | every 10 ticks | Start a Colony for each owned room, stop it when the room is lost |
| Colony ROOM | Empire | critical | every tick | Observe the room's controller level and spawn energy |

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
  N -- none left --> H[Always-run work<br/>creeps carry out orders, later]
  H --> G[Every 200 ticks:<br/>forget dead creeps]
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
