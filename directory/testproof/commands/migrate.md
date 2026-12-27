---
description: Move a Selenium, Cypress, WebdriverIO or Protractor suite to Playwright.
argument-hint: "[folder of the old tests]"
---

Move a test suite to Playwright. The user names the folder of the old tests; ask for it if it is missing.

Load the `testproof` skill, read its migration guide and follow that workflow in order.

1. Take the inventory first. It only reads. Show its numbers and agree on the scope with the user.
2. Build the new project next to the old one, and move the first area completely before the others.
3. Keep the old tests until both suites have run side by side. Delete nothing without the user's yes.
