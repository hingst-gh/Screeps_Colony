# 0066 CLAIM creeps first, TOUGH boosts counted, and three more things a new room is scored on

## Defence

- **An enemy with CLAIM parts is shot first** (`TowerPlan.choose`, and
  the defenders' common target in `DefenseProcess`). One touch of our
  controller by such a creep blocks safe mode for 1,000 ticks. It has
  few hits and no other purpose in our room. The usual limits still
  hold: no shot that healing undoes, none at the room's edge unless it
  kills. Starting safe mode when such a creep nears the controller
  during an attack was already in place.
- **Boosted TOUGH parts are counted** (`Boosts.tough`,
  `ThreatModel.through`). A boosted TOUGH part lets through 70, 50 or
  30 percent of the damage that lands on it, and such parts sit in
  front. Until now a tower would fire on a creep whose TOUGH parts and
  healers together undo every shot. Now the damage is cut first and
  then compared with the healing, for tower fire, for the defenders'
  kill mark and in the battle model that sizes a defence
  (`DefencePlan.raider` puts the TOUGH parts in front).

## Choosing a room to claim

`ExpansionPlan.score` counted sources, distance, sources we already dig
there and nearness to an enemy. Added, from the comparison with other
bots:

| What | Score | Why |
|---|---|---|
| A mineral none of our rooms digs | +12 (`EXPAND_SCORE_NEW_MINERAL`) | Boosts need all seven base minerals, and minerals sell for several times what energy does |
| Each free source next door, up to 4 | +3 each (`EXPAND_SCORE_REMOTE`) | Over half of a grown colony's income is dug outside its own room. Free means: the room is seen, nobody owns or has reserved it, no Source Keepers, no other player's miner at the source |
| Out of our terminals' reach | -10 (`EXPAND_SCORE_UNCONNECTED`) | The other rooms cannot send it anything. Only counted where the game offers `Game.map.hasTerminalConnection` |

A second source (20) still outweighs any of these. `explain("Expansion")`
shows the mineral, the free sources and the reach beside each score.

## Not yet seen live

No boosted enemy and no CLAIM creep has come to W29S22, and no room is
being chosen while the colony is level 2.
