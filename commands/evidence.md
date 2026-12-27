---
description: Put every test result on one HTML page, with what is missing or outdated.
argument-hint: "[output file]"
---

Create the evidence page. Output file, if given: $ARGUMENTS

1. Use `npm run evidence --` if the project has that script. Otherwise run
   `node "${CLAUDE_PLUGIN_ROOT}/skills/testproof/templates/shared/scripts/evidence.mjs"` from the project root.
   Pass the output file as `--out <file>`.
2. Give the user the path of the page and a short summary: what is good, what needs attention, and what is missing.
3. For missing or outdated evidence, name the command that creates it. Do not run it unless the user asks.
