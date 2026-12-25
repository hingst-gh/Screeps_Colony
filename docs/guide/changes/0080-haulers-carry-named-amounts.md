# Change 80: haulers carry named amounts at the storage link

A fix, live from level 5 (the first links).

## What was wrong

A simulated room at levels 6 and 7 (a link at the far source, one
beside storage, one at the controller) was run for 6,000 ticks with
its energy flows counted. The sources gave 120,000. Haulers put about
1,000,000 into the link beside storage and took about 1,000,000 out
again.

A hauler was sent to load that link with what the controller's link
had room for, say 400, but handed over all it carried, up to the
link's 800. The rest then counted as surplus and another hauler
carried it back to storage. Taking the surplus out also took the part
that was about to be sent on.

No energy was lost, but haulers spent their time on it, each handover
costs CPU (the account's limit is 60), and upgraders waited.

## What changed

A carry task can name an amount. It is named for loading the link
beside storage (what the controller's link will take) and for
emptying it (the surplus only). Everything else is carried as before.

In the same simulated room: through the storage link 100,000 instead
of 2,000,000 in 6,000 ticks.

## Also seen in that run, not changed here

Haulers of 1,600 capacity take a full load out of storage for a small
need and put the rest back: about 400,000 out and 380,000 back in
6,000 ticks. Sizing those loads was tried and taken out again: it
stopped a remote crew from being replaced in the Source Keeper room
test, for a reason not yet found.

At level 7 with two sources, making creeps took 44% of the energy
dug: three 48-part haulers were kept where one would carry the load,
and mineral miners cost another 9%. Passed to the planning thread.

## Where

`HaulingProcess` (the matching loop), `CreepRunner` (withdraw and
transfer), test `test/colony/Carrying.test.ts`. The simulator's
withdraw and transfer now take an amount.
