---
description: Rank the flaky tests, worst first, from the result files of past runs.
argument-hint: "[result files, oldest first]"
---

Find the flaky test to fix first. What the user gave: $ARGUMENTS

Read "Flaky tests" in `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/ci-triage.md`.

1. Read the result files the user named, oldest first, or the ones in the project's `reports/` folder. This edition
   keeps no run history of its own.
2. Report the ranking with how many runs it is based on, and list broken tests separately from flaky ones.
3. For the worst flaky test, read its code and name the likely cause with file and line.

If there are only a few runs, say so: the ranking gets better with more runs.
