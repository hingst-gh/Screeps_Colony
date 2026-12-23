# Change 32: a young colony under attack; what earns trust

## What was seen live

Another player (Casualkilla420, who owns a room two rooms east) sent
two ranged hunters with healing into our new colony W23S26, wiped its
spawn site and took over the room next door that we harvested. The bot
kept sending settlers and a miner into the hunters. That player had been
marked "cooperative (earned)" shortly before, only because their creeps
had been in our rooms for 2,000 ticks without shooting.

## What changed

All three are general rules. None names a room or a player.

- **A young colony under attack gets nobody sent.** "Young" is any
  colony without a spawn or under 550 spawn capacity; "under attack" is
  threat level 2 or more, as its Defense process rates it. Settlers and
  miners from the parent stop, and start again once the colony has been
  quiet for 500 ticks. While it is held it does not keep the empire
  from choosing another room to found.
- **Armed presence earns no trust.** Time in our rooms counts toward
  "cooperative" only for players whose creeps there carry no weapons.
  Armed creeps are still tolerated, as before, until they act.
- **A room where a player attacked is avoided for 3,000 ticks**, not
  the 500 used for Invaders. Invaders die of age; a player comes back.

## Added the same day: falling back

Seen after the first version went live: three settlers stayed in the
room and kept being shot. Now, while a young colony without a spawn is
held, its creeps fall back to the nearest colony able to take them and
work for it (they become its pioneers). New settlers are sent when the
hold ends.

## Why not fight for the room

The parent colony is at controller level 4 with 1,300 spawn capacity.
The hunters keep their distance, shoot and heal each other. Anything
that colony can build today deals less damage than they heal or cannot
catch them, so defenders would be more creeps lost. The claim itself is
kept: a controller cannot be taken by shooting creeps, and it holds for
about 20,000 ticks without upgrading. The bot goes back in when the
room is quiet.

This stays within the conduct rules: the player is now Hostile, and the
bot would fight them in its own rooms if it could win. It does not go
after them elsewhere.

## Limits

- Nothing yet beats ranged creeps that heal. That needs ranged
  defenders with healing of our own, and at home the towers and the
  rampart line. It is the next thing to build.
- If the attacks do not stop, the claim will run out. Giving the room
  up on purpose is not decided by the bot.
