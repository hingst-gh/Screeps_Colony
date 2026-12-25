# 0085: A longer time limit for tests

**What changed.** Tests may now take 30 seconds each instead of 5
(`vitest.config.mjs`). The bot plays the same.

**Why.** Three deploys in a row failed on 2026-12-25 with every test
passing but one, "Test timed out in 5000ms", in a siege test that takes a
second on a developer's machine. The machine that tests before a deploy is
slower and runs the test files side by side, and the suite has grown to 80
files. A failed test run means nothing is deployed, for every change waiting
behind it.
