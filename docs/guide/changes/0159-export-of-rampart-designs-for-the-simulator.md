# 0159: Export of rampart designs for the simulator

**What:** A test helper (`test/export/SiegeExport.test.ts`) that writes
planned bases and rampart designs as files for the Sim Lab, and a page
(`docs/guide/rampart-designs-to-test.md`) that says which designs are
to be compared there and what to measure.

**Why:** The owner wants no change to ramparts until the designs have
been tested in the simulator against level 8 players and every type of
attack. The simulator needs our bases and each design as files, drawn
by the bot's own planner and not by hand.

**How it works:** The helper runs the bot on a room's real ground in the
test simulator from level 2 to 8 and writes, for levels 4 to 8, the
base and twelve rampart overlays: four lines (today's, today's with
covered miners and links, the tightest line round the sources, the line
out of range of fire) times three inner layers (none, the buildings the
bot covers today, links and labs too).

**In the game:** Nothing changes. The helper is skipped in the normal
test run and is not part of the bot. The hold on rampart changes stays.
