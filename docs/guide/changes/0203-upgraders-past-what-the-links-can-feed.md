# 0203: Standard upgraders past what the links can feed

## What was seen

Live at W26S23, level 5, at the 4:17 AM check on December 28. Storage stood at 50,625 against a reserve of 20,500, and the budget for upgrading was 36 WORK parts. The room made 21.4 points a tick.

- Its links are 41 tiles apart. A link sends 776 energy once every 41 ticks plus loading, about 17 a tick: enough for one standard upgrader of 16 WORK. The rule made no more than the links could feed.
- The rest of the budget went to "excess" upgraders: small creeps with equal WORK, CARRY and MOVE that fetch their own energy from storage. Five of them, 25 WORK, added about 5 points a tick between them, because they spend most of their life walking. The spawn was 86% busy, partly making them.

## What changed

What the links cannot carry, haulers carry.

- Past the links' limit, further standard upgraders stand at the container by the controller. Their tiles are those in reach of the container and the controller that the link-fed upgraders do not use.
- Haulers fill that container from storage while such an upgrader is there, and the hauler count includes the carrying.
- The container is no longer retired when the controller's link is built. It is kept and mended (about 0.1 energy a tick) until level 8, where one upgrader does all the game allows.
- An upgrader fed from the container is marked (`feed` in its memory). One that also touches the link takes from the link while the container is empty.
- `explain("Upgrade ROOM")`: "Fed through links: they can keep N standard upgraders working. Up to M more stand at the container by the controller, which haulers fill."

A hauler of two CARRY and one MOVE moves 100 energy for 150 energy of body; a small upgrader walking for its own carries 50 for 200 and does no work while it walks. That is why this is cheaper than more small upgraders.

The rule that a further standard upgrader is only made for a whole one's worth of budget stays.

## To watch live

W26S23 should order a second standard upgrader, its container at 27,42 should be filled and mended (it had worn down to 65,000 of 250,000 hits), and the room's points a tick should rise from 21 toward 32. Excess upgraders alive now live out their time.

## Tests

`test/colony/Growth.test.ts`: "past what the links can feed, standard upgraders stand at the container and haulers fill it". The older test of the link pair still shows that the container is not filled while the links can feed every upgrader.
