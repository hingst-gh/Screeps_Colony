# 0134: Road-building haulers keep to their own route

## Why
Home's remote sources looked like they brought home barely what they
cost. Tracing each hauler showed the digging and the plain haulers were
fine: the three haulers with a WORK part brought home nothing. They
put whole loads into a sister colony's road 20 tiles off their own
way, and each died out there with about 350 energy aboard.

## What changed
- Away from home, a hauler with a WORK part goes to a road site only
  when it is within 5 tiles of where it walks. Its own route's sites
  are; another colony's road through the same room is not.
- With under 250 ticks left it no longer stops for road work and
  carries its load home.

## Note
usage() counts only energy handed in at home, so energy a hauler
builds into its own road still shows as cost with nothing against it.
