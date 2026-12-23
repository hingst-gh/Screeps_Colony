# Change 30: worked sources replace their crew; miners for a new colony

## What was seen live

- A remote source that had lost its miner ordered no new one while two
  of its haulers were alive, because a nearer source lacked one hauler.
  The rule "one source at a time" was meant for opening a new source.
- In the new colony, settlers took turns on its source's single digging
  spot. The spawn site grew by 5 energy per tick from a source that
  renews 10, and settlers stood idle.
- A first room with its own spawn showed "needs settlers, but no colony
  can send them".

## What changed

- Only a remote source with no creeps at all waits for the source
  before it. One that is being worked always replaces what it loses.
- The parent colony now also sends one miner per source to a new colony,
  until that colony can make full miners itself. The miner stays on the
  digging spot; the settlers carry what it digs and build.
- The stray message is gone.
