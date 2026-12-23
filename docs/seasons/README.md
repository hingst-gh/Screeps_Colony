# Seasons

Screeps seasons are short-lived worlds with their own rules. This folder keeps
one record per season, so the bot does not collect dormant season code and the
lessons are not lost.

## How season code is handled

1. **Shared code first.** Anything the main world can also use (minerals,
   terminal, factory, deposits, selling) is ordinary bot code. It is not
   "season code" and stays after the season.
2. **Season-only code sits in one place behind one switch.** Whatever exists
   only because of a season's rules is kept together and runs only when the
   bot detects that season's world. The season record lists every such piece.
3. **At season end:** the last version that ran is tagged in git
   (`season-NN-final`), the recap in the season record is finished, the
   season-only code is removed from `main`, and the season deploy step is
   taken out of `.github/workflows/deploy.yml`.
4. **A new season** starts from `main` with a new record copied from the
   layout of the last one. Old season code can be looked up under its tag.

## Records

- [Season 12](season-12.md) (December 1, 2026 to February 1, 2027): terminal nodes, commodity score. A test run.
