---
description: Break the app on purpose, one thing at a time, and list the breaks no test noticed.
argument-hint: "[test files or prove options]"
---

Prove that the tests in this project catch real bugs. What the user gave: $ARGUMENTS

Read Gate 3 in `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/quality-gates.md` first.

1. Use `npm run prove --` if the project has that script. Otherwise run
   `node "${CLAUDE_PLUGIN_ROOT}/skills/testproof/templates/shared/scripts/prove.mjs"` from the project root.
2. Run it with `--list` and show what would be broken.
3. If the app is not on this computer, ask the user before adding `--allow-host`. Never use it for production.
4. Add `--allow-write` only for paths the tests need while something is broken, usually the login.
5. Run it, then report the score, every missed break with the check that would catch it, and what was not judged.

Report only. Change tests when the user asks for it.
