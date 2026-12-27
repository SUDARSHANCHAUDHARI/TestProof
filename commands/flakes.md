---
description: Rank the flaky tests, worst first, from the history of test runs.
argument-hint: "[result files, oldest first]"
---

Find the flaky test to fix first. What the user gave: $ARGUMENTS

Read "Flaky tests" in `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/ci-triage.md`.

1. Use `npm run flakes --` if the project has that script. Otherwise run
   `node "${CLAUDE_PLUGIN_ROOT}/skills/testproof/templates/shared/scripts/flakes.mjs"` from the project root.
   Pass the result files the user named, oldest first.
2. Report the ranking, and list broken tests separately from flaky ones.
3. For the worst flaky test, read its code and name the likely cause with file and line.

If the history has only a few runs, say so: the ranking gets better with more runs.
