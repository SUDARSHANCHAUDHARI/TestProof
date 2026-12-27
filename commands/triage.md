---
description: Group the failures of a red test run by cause and say what to do about each.
argument-hint: "[result files or CI run]"
---

Explain a red test run. What the user gave: $ARGUMENTS

Read `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/ci-triage.md` and follow "Working through a red run".

1. Use `npm run triage --` if the project has that script. Otherwise run
   `node "${CLAUDE_PLUGIN_ROOT}/skills/testproof/templates/shared/scripts/triage.mjs"` from the project root.
   Pass the result files the user named. For a CI run, download its result files into a new folder first.
2. Start with the biggest group. Read one trace or error per group before you name a cause.
3. For each group report the cause, the evidence, whether it is a test bug, an app bug or the environment, and
   the fix.

Never suggest added waits, retries or looser checks to get a green run.
