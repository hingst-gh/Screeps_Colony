# 0106: Named rooms are reached and watched; no walk through another zone

## Why
The owner named W26S21 and W26S23 as the rooms to claim. Live, the bot
said neither was within 4 rooms: W26S21 is six rooms away by the only
way there, further than scouts (5) and claims (4) go, and W26S23 was
dropped because another player's name stood in a note 10,000 ticks
old. Nobody would have looked again for 20,000 ticks.

Also seen live: two miners sent to the colony two rooms south walked
west into rooms of the normal zone, which has no way into ours, and
stayed at the zone wall.

## What changed
- A room named with `designate` may lie up to 8 rooms from a colony
  (`EXPAND_RANGE_NAMED`). It counts as in reach while another player
  owns it, since it is where we are going, but nothing is reached
  through it (`ExpansionProcess.reachOf`).
- Scouts look at every named room every 1,500 ticks until it is ours
  (`SCOUT_NAMED_TICKS`), whether or not a claim is being looked for,
  and may cross other players' rooms to get there, as scouts do.
- A creep's path between rooms never goes through a room of another
  zone (respawn, novice, normal): `Mover` shuts such rooms in the
  search.

## Tests
`test/expansion/NamedReach.test.ts`. The zone rule in `Mover` has no
test of its own: the simulator has one zone.

## Not seen live yet
Watch: a scout order for W26S23 and W26S21 from the nearest colony,
and `explain("Expansion")` naming W26S23 with a real refusal (owner,
safe mode) or as the choice.
