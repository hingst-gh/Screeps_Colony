# 0232: The terminal takes the old drop-off tile when storage is boxed in

## What was seen

W29S22 reached level 6 at tick 75861120 and placed labs, an extractor and extensions, but no terminal. The season room E3S22, level 6 since the afternoon, had none either. In both, storage was ringed by three extensions, three roads and its link. The tiles for the link and the terminal are set aside at level 5; by then one tile was left and the link took it. At level 6 the Build process found no tile and said nothing.

For the season this is the whole score: goods are sold through terminals.

## What changed

With no tile set aside and none free beside storage, the terminal goes on the old drop-off tile. That tile touches storage and the plan keeps other buildings off it. If the old drop-off container still stands there, it is taken down first; with storage beside it it serves nobody. If that tile is built on as well, the decisions say once that there is no tile.

The factory at level 7 already falls back to a free tile of the base, so it is always placed.

## Tried and dropped

Setting the two tiles aside from the start, before the first extensions. It moved one early extension four tiles and an early-game test went from under 900 energy lying at the sources to 2,300. The fallback needs no change to the early layout.

## Files

- `src/processes/colony/BuildProcess.ts`
- `test/colony/Level6.test.ts`: storage with every other tile built on gets its terminal on the drop-off tile
