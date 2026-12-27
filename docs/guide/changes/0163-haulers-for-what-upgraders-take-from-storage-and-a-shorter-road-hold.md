# 0163: Haulers for what upgraders take from storage, and a shorter road hold

From the live check at tick 75797590 (57.0 points a tick over 2,547
ticks, under the 60 we watch for).

## Storage piled up while the controller went short

W26S23's storage went from 8,799 to 49,553 against a reserve of about
6,600. The upgrade rule had asked for the right crew (a budget of 37
WORK parts, three standing upgraders), but they came hundreds of ticks
late and at times none stood there.

The cause was carrying, not the spending rule. The number of haulers
was counted from the room's own two sources only. What remote crews
bring goes into storage, and what the upgraders use beyond the room's
own 20 a tick has to be carried from storage to their container. With
36 WORK that is 16 a tick nobody was counted for. Three haulers never
rested, 22 recipients waited, and the spawn stood at 63 energy, so
every new creep, upgraders included, waited for its energy.

Now the hauler count adds that flow: the standing upgraders' WORK
parts less 10 a tick per source of the room, times the measured round
trip between storage and the upgraders' container. Excess upgraders
fetch their own and are left out; so is a room whose controller has a
link. `explain("Hauling ROOM")` names the extra flow. The limit of six
haulers a room stays.

The 1,500-tick spread of note 0161 is unchanged: at 43,000 over the
reserve it already asks for 28 more WORK parts.

## A source 95 tiles away held against a sister at 69

After W29S23 reopened, W29S24 worked W28S23's source over 95 tiles,
with 7,200 of road still to build, while W29S22, 69 tiles away, had a
free place and its spawn was 36% busy. An unfinished road held a
source while the holder was at most 1.5 times as far as a sister; 95
is 1.38 times 69. `REMOTE_ROAD_HOLD_FACTOR` is now 1.25. A finished
road still holds.

## Checks and limits

`test/colony/StorageToUpgraders.test.ts` (a room with full storage
gets more haulers than its sources alone call for) and the live case
in `test/outposts/OutpostPlan.test.ts`. Not seen live. Still open from
the same check: five of nine home haulers died loaded.
