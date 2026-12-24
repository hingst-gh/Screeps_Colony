# 0048 Siege: the boosted version

**What changed.** The Siege process can now plan and run a boosted squad. It
stays switched off: the labs that do the boosting are not built yet, and until
they are every siege is planned without boosts, exactly as before.

**How a tier is chosen.** Boosts cost minerals, so they are used only when
needed:

1. Without boosts, if that works.
2. Else the lowest tier (1, 2, then 3) with which it works and for which the
   home room holds the compounds twice over: for the squad and for one relief.
3. If boosts would do it but compounds are missing, nothing is sent, and the
   notification names what is short, for example "short of 480 LO, 120 GO".

**What happens then.**

- The bodies are shaped for the tier: TOUGH in front, fewer MOVE parts.
- Each creep is boosted at home before the squad leaves. A creep the labs
  cannot boost is never sent: its body was sized to live on boosts.
- Relief creeps are boosted before they set out too.
- On the way back the boosts are taken off before the creep is taken apart,
  which returns half the compounds.

**What it changes in practice** (from the sizing, against one tower four tiles
from the target's spawn):

| Home room | No boosts | Tier 1 | Tier 3 |
|---|---|---|---|
| Level 4 (1,300 energy) | not possible | not possible | not possible |
| Level 6 (2,300 energy) | not possible | 3 wreckers, 5 healers, 1 ranged | 3 wreckers, 3 healers, 1 ranged |
| Level 7 (5,600 energy) | 3 wreckers, 5 healers, 1 ranged | 3 wreckers, 3 healers, 1 ranged | 3 wreckers, 3 healers, 1 ranged |

**The door to the labs.** `src/siege/SiegeBoosts.ts` holds a small contract,
`BoostService`: is this room ready to boost, boost this creep with these
amounts, take the boosts off. The colony's lab code will supply it. Your rule
that a siege may delay other production only by a marginal number of ticks is
enforced on that side, where the labs are scheduled.

**Seen live?** No, and it cannot run yet: no labs. In tests, with stand-in
labs: a level 6 home room breaks a tower and a spawn it cannot touch unboosted,
loses no creep, sends nobody in unboosted, and takes every boost off again.

**Numbers you can change:** `SIEGE_BOOST_WAVES` 2 (how many squads' worth of
compounds must be in stock before a boosted siege starts).
