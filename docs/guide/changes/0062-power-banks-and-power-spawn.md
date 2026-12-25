# Change 62: power banks and the power spawn

Built ahead for controller level 8. Asked for by Drenin on 2026-12-24:
build and research as much as possible; this is the power side of the
game. Nothing here runs before level 8.

## What was missing

The scouts noted power banks, and nothing used the notes. The bot had no
way to get power, and no code to run a power spawn.

## What changed

- **Choosing a bank** (`src/power/PowerBankPlan.ts`). For every bank
  noted in the highway rooms within 3 rooms, the bot works out the
  crew: how many attacker and healer pairs must hit at once to break it
  before it decays, how many pairs' lives that takes in all, how many
  carriers, and what all of that costs in energy for each power. A bank
  is taken at 15 energy or less for each power. The intel note on a
  bank now also holds its hits, the free tiles beside it, and the name
  of any other player whose fighters stand at it.
- **Never a fight over a bank.** A bank with another player's crew at it
  is left, whether that player is in the league or not, and our crew is
  called off if theirs gets there first. Rooms on the no-go list are
  left too.
- **Breaking it** (`src/processes/colony/BankProcess.ts`, shown as
  `Bank ROOM`). The healer is made first, then the attacker. The
  attacker has only as much ATTACK as the healer can heal away, since
  the bank returns half of every blow. It strikes only with its healer
  in reach. Replacements arrive as the old pair dies. Carriers are
  called when the time left equals their way there, and the last blows
  are held until they stand by.
- **Bringing it home.** Carriers take the power from the bank's ruin or
  from the ground, walk home and put it into storage. The crew is
  removed when its part is done.
- **The power spawn** (`src/processes/colony/PowerProcess.ts`, shown as
  `Power ROOM`). One power and 50 energy a tick become account power
  level, while storage holds 150,000 energy and the room is not under
  attack. The level 7 and 8 economy work places the power spawn and has
  the keeper load it.

## Why these numbers

- A bank has 2,000,000 hits. A pair does 600 a tick and has about 1,250
  working ticks after the walk, so three pairs' lives per bank. Three
  pairs cost 30,300 energy, four carriers 10,000: about 8 energy for
  each power on a full bank next door.
- Power sells for about 19 times the price of energy on shard1
  (December 2026), so 15 energy for each power leaves a wide margin.
- Processing costs 50 energy for each power, far more than fetching it.
  That is why processing waits for 150,000 energy in storage, and why
  no new bank is started while the room holds 12,000 power.

## Tested

A hand-made test world (`test/power/world.ts`) with a bank that hits
back, a ruin that decays to a pile, creeps that age, and a spawn that
makes one creep at a time. In it a full bank next door is broken in
about 3,300 ticks with one pair at a time, all 5,000 power reaches
storage, the attacker never falls under half its hits, no power lies
unattended, and the crew is gone at the end.

## Not yet covered

- Boosted crews, which need fewer creeps.
- Ranged attackers for a bank with a single free tile.
- A bank further than 3 rooms, and more than one bank at a time.
- Using power creeps: the next change.
