# Reporting

## Playwright

| Where | Reporters | Output |
|---|---|---|
| Local | `list` + `html` + `junit` + `json` | `playwright-report/` (open: `npm run report`); `reports/` for `npm run triage` and `npm run trace` |
| CI (sharded) | `list` + `blob` + `junit` + `json` | `blob-report/` per shard, merged with `npx playwright merge-reports --reporter html ./all-blob-reports`; `reports/junit.xml` for the CI test tab |
| Optional | `allure-playwright` | `allure-results/` -> `npx allure generate ./allure-results -o allure-report` |

Make reports useful:
- `test.step('add product to cart', async () => {...})`: readable steps in HTML/Allure.
- Tags (`{ tag: '@smoke' }`) and annotations (`{ annotation: { type: 'issue', description: 'JIRA-123' } }`).
- Attach evidence: `await testInfo.attach('order', { body: JSON.stringify(order, null, 2), contentType: 'application/json' })`.
- Screenshots and video on failure, traces on failure locally: already configured. Projects with a login record no
  traces in CI, because a trace contains request bodies and cookies. Turn it on (`'on-first-retry'`) only when nobody
  outside the team can open the CI reports; artifacts of a public repository can be downloaded by others.
- Never put secrets in step names, attachments or logs. `fill(password)` does exactly that: Playwright writes the value
  into the step title. Fill passwords with `fillSecret()` from `BasePage` (`npm run audit` checks this).

## Jest

| Reporter | Output |
|---|---|
| `default` | console |
| `jest-junit` | `reports/junit.xml` (CI test tab; GitLab shows it in merge requests) |
| `jest-html-reporters` | `reports/html/index.html` |
| `allure-jest` (optional) | `allure-results/` via `testEnvironment: 'allure-jest/node'` |

## Evidence report

One page for people who do not read test output: what is proven, what is not.

```bash
npm run verify; npm run prove; npm run flakes; npm run evidence    # writes reports/evidence.html
```

- Sections: quality gate, last test run, proof run, requirements, code audit, flake history.
- "Proven" needs fresh evidence in every section and no findings. Missing evidence, a part of a run, or evidence older
  than the code gives "Not fully proven". A failed gate or test, an audit error, a failing requirement or a P1
  requirement without a test gives "Not ready".
- It works offline, has no scripts, and leaves out error messages, because they may hold data from the app. Test names
  and requirement titles are shown, so check those before sending the page outside the team.
- "Last test run" is whatever ran last. After running a single file it shows only those tests, so run `npm run verify` first.
- It only reports and never fails a build. `verify.sh` is the gate.

## Allure

- Allure 3 CLI is the npm package `allure` (no Java): `npx allure generate ./allure-results -o allure-report`,
  `npx allure open allure-report`. (Allure 2 needs Java and `allure-commandline`.)
- History/trends need the previous report's `history/` folder copied into `allure-results/` before generating
  (store it as a CI artifact or on GitHub Pages / GitLab Pages).

## Flaky test visibility

- CI retries mark tests as "flaky" in the HTML report: review them weekly; each flaky test gets a ticket and a root cause.
- Quarantine only with a tag (`@quarantine`) excluded from the blocking job and run in a non-blocking job,
  never by deleting or `.skip`-ing without a ticket.
