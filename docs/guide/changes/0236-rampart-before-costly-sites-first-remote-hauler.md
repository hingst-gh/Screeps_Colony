# 0236: The rampart before a costly building, and the first remote hauler before builders

## What was seen

**A site walked over.** In W29S24 a league member's guard crossed our base three times in 800 ticks (75871088, 75871843, 75871908) and each time stepped on the terminal's construction site at 24,27. The game removes a construction site when another player's creep steps on it, a league member's as much as an enemy's. The site was lost at 9,355, 5,475 and 325 built: about 15,000 energy. Nobody did anything wrong: the tile was open ground on their way.

**Remote energy left lying.** In W26S23 the haulers of three remote sources aged out one after the other (75872592, 75872978, 75873170). Their successors stood in the spawn's line behind two builders and two reservers. With two haulers for three sources, all three containers stood full and 4,200 lay on the ground; remote income fell from 27 to 20 a tick.

## What changed

- **A costly building gets its rampart first.** The terminal, factory, power spawn and nuker get a rampart anyway, until now after they were built. Now the rampart is built on the tile first and the building's site is placed only once it stands: on our rampart no other player's creep can stand, so nobody can step on the site. The tile is kept for the building while its rampart is raised (state `ahead` of the Build process).
- **A bare site with little built is begun again.** A site of one of those buildings that stands without a rampart and has less than a tenth built (`SITE_RESTART_BELOW_SHARE`) is taken back and started again under a rampart. One further along is finished as it stands: taking it back would lose more than the risk is worth.
- **The first hauler of a dug source goes before builders and reservers.** While a remote source has a living miner and no hauler that still counts, its hauler wish has priority 51 (`SPAWN_PRIORITY_REMOTE_HAULER_MISSING`), just under a missing remote miner (52) and above builders (50) and reservers (49). The second and later haulers of a source keep the usual 45.

## Why

- A rampart costs 1 energy to place and little to raise; a terminal site lost half built costs up to 50,000. The same holds for every building of 100,000.
- This does not change the rampart layout: the same ramparts over the same buildings as before, only built earlier. The hold on rampart changes until the Sim Lab tests is about the line and its design, which is untouched.
- A miner without a hauler digs into a container that fills in about 200 ticks; after that everything it digs decays on the ground, while the miner, the reserver and the road are still being paid for. A builder or a reserver arriving 100 ticks later loses nothing comparable.

## What to watch

- W29S24: a rampart at 24,27, then the terminal site, and no more sites lost there.
- W26S21 (site at 42,199) and W26S23 (18,342) keep their bare sites: both are past a tenth. If one is walked over, it restarts under a rampart.
- W26S23: ticks a dug source stands without a hauler at the next change of crew; remote income back near 27 a tick.
- Builders and reservers arriving later than before when several sources lose their last hauler together.

## Tests

- `test/colony/Level6.test.ts`: "builds the terminal's rampart first, takes back a bare site with little built and keeps one far along".
- `test/colony/Outposts.test.ts`: "a remote source that is dug with no hauler left".
- The test world now lets a building be begun under a standing rampart, as the game does.
