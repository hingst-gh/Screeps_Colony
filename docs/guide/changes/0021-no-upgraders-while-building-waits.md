# Change 21: no new upgraders while building holds their energy

## What was seen

While the storage was being built, two upgraders stood idle at the
controller: their container is filled last during such a build (change
18), so they had nothing to upgrade with. The bot still ordered their
replacements at 1,300 energy each.

## What changed

While a spawn, tower, extension or storage site holds upgrading back,
no standard or excess upgrader is ordered. Those alive stay and use
whatever reaches them. Ordering resumes when the sites are done, when
storage holds enough to pay for them, or when the controller comes
within 5,000 ticks of losing a level.

The rule that decides "held back" is now in one place,
`BuildOrder.holding` in `src/build/BuildOrder.ts`, used by both the
Hauling and the Upgrade process.

## Limits

- The controller makes no progress during a long build. With a downgrade
  timer of tens of thousands of ticks that is safe.
- After the build, the first upgrader takes its spawn and walking time
  to start.
