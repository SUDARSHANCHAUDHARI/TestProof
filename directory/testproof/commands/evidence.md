---
description: Summarise the latest test results on one page, with what is missing or outdated.
argument-hint: "[output file]"
---

Write the evidence summary. Output file, if given: $ARGUMENTS (otherwise `reports/evidence.md`).

Read "Evidence summary" in `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/reporting.md`.

1. Use only result files and command output that exist. Do not run anything unless the user asks.
2. Give the user the path of the page and a short summary: what is good, what needs attention, and what is missing.
3. For missing or outdated evidence, name the command that creates it.
