# Screeps Colony

An operating-system style Screeps bot: a kernel that schedules small
processes. The design is in `docs/superpowers/specs/`.

## Understanding it

- [How the bot works](docs/guide/how-it-works.md): each part, why it is there, where to change things.
- [Process workflow](docs/guide/process-workflow.md): what starts what, and the order of a tick.
- [Change notes](docs/guide/changes/): what each pull request added and why.

## Working on it

    npm install
    npm test          type check and unit tests
    npm run build     bundles src/ into dist/main.js

## Deploying to the live server

Deploys go through the Screeps web API with an auth token. Create one at
<https://screeps.com/a/#!/account/auth-tokens> and provide it as the
`SCREEPS_TOKEN` environment variable. Never commit it.

    npm run deploy:live            build, then upload to the "colony" code branch
    npm run live -- status         show branches and which one is active
    npm run live -- activate colony     go live with the new bot
    npm run live -- activate ScreepsAI  roll back to the old bot

Uploading never changes the active branch. Going live and rolling back
are the separate `activate` command.

## Watching it

    npm run live -- console "tree()"       run a console command in game
    npm run live -- memory colonies        read part of Memory
    npm run live -- room W24S27            server-side room totals

Optional settings: `SCREEPS_SHARD` (default `shard1`), `SCREEPS_BRANCH`
(default `colony`), `SCREEPS_SERVER` (default `https://screeps.com`).
