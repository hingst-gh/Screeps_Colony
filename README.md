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

### Automatic deploys

`.github/workflows/deploy.yml` does the first command for you: whenever
`main` changes it runs the tests and, if they pass, uploads the build to
the "colony" code branch. It reads the token from a repository secret
named `SCREEPS_TOKEN` (Settings > Secrets and variables > Actions). While
"colony" is the active branch, a merge to `main` is live in about a minute.

Uploading never changes the active branch. Going live and rolling back
are the separate `activate` command.

## Watching it

    npm run live -- console "tree()"       run a console command in game
    npm run live -- memory colonies        read part of Memory
    npm run live -- look W24S27            everything in the room right now
    npm run live -- room W24S27            server-side room totals
    npm run live -- limits                 how much API quota is left

The Screeps API limits how often it may be called. The tool reads what is
left from the server's answers, waits when a limit renews within a minute,
and otherwise refuses. The last quarter of each limit is kept for `deploy`
and `activate`, so watching the room can never block a rollback.

Optional settings: `SCREEPS_SHARD` (default `shard1`), `SCREEPS_BRANCH`
(default `colony`), `SCREEPS_SERVER` (default `https://screeps.com`).
