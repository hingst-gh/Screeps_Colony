# 0216: The housekeeper loads the upgraders' link

## What was seen

Live at W26S21, level 5, ticks 75828300 to 75830700 (the 10:17 AM check on December 28). Storage rose from 44,427 to about 60,000. Two standard upgraders of 16 WORK each upgraded for about 780 of 1,500 ticks and stood empty for the rest. The room made 19.7 points a tick; one upgrader alone had worked 773 of 1,012 ticks before the second came. The link beside storage and the link at the controller were both at 0 most of the time.

The room has three haulers. One keeps house: it carries only from storage to the spawn, extensions and towers, and otherwise waits loaded beside storage. The other two were at the source containers and the extensions. Loading the link beside storage is an ordinary carrying job of low priority, so it fell to those two, who were rarely near. The one hauler that stood two tiles from the link with a full load was not allowed to do it.

## What changed

With nothing urgent open (spawn, extensions and towers full or already being served), the housekeeper puts its load into the link beside storage, up to what the link is asked to hold, and loads again at storage. Only when that link is within two tiles of storage, which is where the bot builds it.

It still serves the spawn, extensions and towers first: an urgent need is checked before the link every tick, and storage is one step away for the next load.

Not while the upgraders are held back for other reasons (building waits, the room is under attack, storage is under the reserve): then nobody is asked to load the link, as before.

## Expected

W26S21's two upgraders working most of their lives: toward 30 points a tick from 19.7 if the links carry it (the two links can send about 776 energy per cooldown). W26S23's link-fed upgrader, empty 16 to 27% of its life, should gain too.

## Files

- `src/processes/colony/HaulingProcess.ts`: the housekeeper's branch
- `test/colony/Growth.test.ts`: one test
