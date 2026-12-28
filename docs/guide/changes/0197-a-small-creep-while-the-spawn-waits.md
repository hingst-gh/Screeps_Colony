# 0197: One small creep while the spawn waits for energy

## What was seen

The siege thread and the Sim Lab ran our siege code from a busy level 8 home. A probe of 90 energy and 15 ticks, asked for at the lowest priority there is, waited 1,500 ticks and was never made.

Cause: a spawn serves the top open wish only. When the room cannot yet pay that wish's full body, the spawn waits and makes nothing else. A busy home always has some wish open, so the bottom of the list was never reached, although the spawn stood idle much of the time.

## What changed

While a spawn waits for energy for its top wish, it may make one creep from further down the list if that creep costs 300 energy or less and takes 30 ticks or less. One for each wait: the wish that waits gets no second one put in front of it.

Never when the wish that waits is urgent (priority 90 and up), or belongs to a crew that brings energy in: miners, haulers, remote crews, reservers, pioneers and the Source Keeper crews. That keeps it inside the owner's rule that a siege may delay other production by a few ticks but never energy.

Who gains: siege probes and bouncers, scouts, and any other small creep low on the list.

## Open, asked of the owner

On a home where the wish that waits is usually an energy crew's, this changes little. Whether a 90 energy creep may also go in front of those is the owner's choice.

## Tests

`test/colony/Decisions.test.ts`: "makes one small creep from further down while the top wish waits for energy, but not ahead of an energy crew".
