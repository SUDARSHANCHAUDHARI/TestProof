# Reporting

## Playwright

| Where | Reporters | Output |
|---|---|---|
| Local | `list` + `html` + `junit` + `json` | `playwright-report/` (`playwright show-report`); JUnit and JSON in `reports/` |
| CI (sharded) | `list` + `blob` + `junit` + `json` | `blob-report/` per shard, merged with `playwright merge-reports --reporter html ./all-blob-reports`; `reports/junit.xml` for the CI test tab |
| Optional | `allure-playwright` | `allure-results/` -> `allure generate ./allure-results -o allure-report` |

Make reports useful:
- `test.step('add product to cart', async () => {...})`: readable steps in HTML/Allure.
- Tags (`{ tag: '@smoke' }`) and annotations (`{ annotation: { type: 'issue', description: 'JIRA-123' } }`).
- Attach evidence: `await testInfo.attach('order', { body: JSON.stringify(order, null, 2), contentType: 'application/json' })`.
- Screenshots and video on failure, traces on failure locally: already configured. Projects with a login record no
  traces in CI, because a trace contains request bodies and cookies. Turn it on (`'on-first-retry'`) only when nobody
  outside the team can open the CI reports; artifacts of a public repository can be downloaded by others.
- Never put secrets in step names, attachments or logs. `fill(password)` does exactly that: Playwright writes the value
  into the step title. Fill passwords through a `fillSecret()` helper in `BasePage` that keeps the value out of the step title, and check
  the report to see that it does.

## Jest

| Reporter | Output |
|---|---|
| `default` | console |
| `jest-junit` | `reports/junit.xml` (CI test tab; GitLab shows it in merge requests) |
| `jest-html-reporters` | `reports/html/index.html` |
| `allure-jest` (optional) | `allure-results/` via `testEnvironment: 'allure-jest/node'` |

## Evidence summary

A short page for people who do not read test output, written by Claude from the files of the last runs.

- One section each: static checks, last test run, break checks, requirements, review findings, flaky tests.
- For each section give the source file or command output and its date. Write "no evidence" where there is none.
- Never call a result current when it is older than the code, or when only part of the suite ran.
- Leave out error messages: they may hold data from the app. Check test names before the page leaves the team.
- It is a summary, not a gate: nothing verifies it and it never fails a build.

## Allure

- Allure 3 CLI is the npm package `allure` (no Java): `allure generate ./allure-results -o allure-report`, then
  `allure open allure-report`. (Allure 2 needs Java and `allure-commandline`.)
- History/trends need the previous report's `history/` folder copied into `allure-results/` before generating
  (store it as a CI artifact or on GitHub Pages / GitLab Pages).

## Flaky test visibility

- CI retries mark tests as "flaky" in the HTML report: review them weekly; each flaky test gets a ticket and a root cause.
- Quarantine only with a tag (`@quarantine`) excluded from the blocking job and run in a non-blocking job,
  never by deleting or `.skip`-ing without a ticket.
