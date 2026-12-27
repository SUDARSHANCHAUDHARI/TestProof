---
description: Break the app's answers on purpose, one at a time, and see whether key tests notice.
argument-hint: "[test files]"
---

Check that the tests in this project catch real bugs. What the user gave: $ARGUMENTS

Read Gate 3 in `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/quality-gates.md` first.

1. Confirm with the user that the tests run against a test environment, never production.
2. Pick the tests (the user's, or the P1 flows) and list the breaks you will try. Show the list.
3. Do one break at a time, as Gate 3 describes. Remove it before the next one.
4. Report every break tried, noticed or missed, the assertion that would catch a missed one, and what you did not try.
5. Check with `git diff` that no temporary break is left.

This is a manual spot check, not a scored run. Keep a new assertion only when the user asks for it.
