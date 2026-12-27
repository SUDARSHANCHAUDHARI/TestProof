---
description: Move a Selenium, Cypress, WebdriverIO or Protractor suite to Playwright.
argument-hint: "[folder of the old tests]"
---

Move a test suite to Playwright. Folder of the old tests: $ARGUMENTS

Read `${CLAUDE_PLUGIN_ROOT}/skills/testproof/references/migration.md` and follow its workflow in order.
`<skill-dir>` in it means `${CLAUDE_PLUGIN_ROOT}/skills/testproof`.

1. Run the inventory first. It only reads. Show its numbers and agree on the scope with the user.
2. Build the new project next to the old one, and move the first area completely before the others.
3. Keep the old tests until both suites have run side by side. Delete nothing without the user's yes.
