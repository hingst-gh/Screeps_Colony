# 0193: A link that stands beside storage keeps its tile

## What was seen

The Sim Lab recorded a nuke landing on a level 8 base that our bot had not laid out itself.

- The creeps do walk out: 11 in the room 300 ticks before, none at the landing, 5 back six ticks after, 10 after 100 ticks. (An earlier note that all creeps die was an inference, not a reading.)
- Six of the seven lost extensions were back within 741 ticks.
- The link beside storage was not rebuilt on its tile, 15,17. A link was built at 13,18, where an extension had stood, so that extension never came back.

Cause: the bot only writes down the tile for the storage link when it plans one. In that base the link already stood, so no tile was ever written down. When the nuke removed it, the plan was made fresh and took the first free tile beside storage, which was the lost extension's.

## What changed

When the plan for the storage link is made and a link of ours already touches storage, that tile is taken. The same for a terminal that touches storage.

This matters for any base the bot did not build tile by tile: one taken over, or one where the owner placed buildings by hand.

## Not changed

- A container lost to the blast is not rebuilt at level 8: storage and links have replaced it.
- One upgrader was 19 tiles from the exit 8 ticks before the landing and was not seen again. The recording does not show whether it got out or died of age. Open.

## Tests

`test/colony/Level6.test.ts`: "keeps the tile of a link that already stands beside storage".
