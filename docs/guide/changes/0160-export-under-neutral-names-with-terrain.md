# 0160: The simulator export can use neutral room names and writes the ground

**What:** The export helper for the Sim Lab (`test/export/SiegeExport.test.ts`)
can write a room under another name (`SIEGE_EXPORT_NAMES`), and writes
each room's ground as a file beside its bases.

**Why:** The Sim Lab's repository is public and the files go to another
service, and the owner's rule is that no room name of ours leaves the
project. With the ground in a file a base can be loaded on a map the
simulator does not have yet, which is how designs get tested on rooms
we do not hold.

**In the game:** Nothing changes. The helper is skipped in the normal
test run and is not part of the bot.
