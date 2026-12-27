---
name: testproof
description: Senior-level test automation with evidence. Builds Playwright + TypeScript (UI, UI+API) or Jest + Axios (API) frameworks with multi-role and MFA login, per-worker sessions, zod contracts from an OpenAPI spec, Docker-pinned visual regression, an accessibility suite, cross-browser and mobile projects, CI with failure triage, and a requirements traceability matrix. Also migrates Selenium, Cypress and WebdriverIO suites to Playwright, triages red CI runs and flaky tests, and turns requirements into a test plan. Checks whether tests catch real bugs by breaking the app's answers one at a time. Use when asked to set up or scaffold a test automation framework, automate a web app or API, migrate a legacy test suite, investigate failing or flaky tests, write contract tests from an OpenAPI spec, map requirements to tests, check whether tests catch real bugs, or audit an automation suite.
version: 0.1.0
---

# TestProof (directory edition)

Builds and runs test automation the way a senior QA engineer would: layered, typed, parallel-safe, CI-ready,
and checked by gates rather than claimed. Then fills it with meaningful tests for the real application.

## What this edition is

Guides only. It ships no scripts, templates or hooks:

- You write the project files yourself, following the guides, with your normal file tools.
- Every check runs through the tools in the user's project (Playwright, Jest, TypeScript, ESLint, Prettier). The guides
  write `playwright test` or `eslint .`: run the installed tool through the project's package manager (`npx`, `pnpm exec`).
- Names used in the guides (`logIn`, the `sessions` fixture, `fillSecret`, `pollUntil`, `toMatchSchema` and so on)
  are helpers that you write in the user's project. Check that one exists before you call it.
- Before installing packages or starting Docker, say so.
- Do not open or print the file that holds test account passwords (usually `.env`). The tests read it; you do not need to.

## Pick the mode

| The user wants to... | Mode |
|---|---|
| create a new framework / automate an app or API from scratch | **Build** (phases 1-8 below) |
| add tests or features to an existing suite | **Extend**: [discovery](references/discovery.md) "Existing project", then phases 3-8 |
| move Selenium / Cypress / WebdriverIO / Protractor tests to Playwright | **Migrate**: [migration](references/migration.md) |
| understand a red CI run or flaky tests | **Triage**: [CI triage](references/ci-triage.md) |
| know whether the tests catch real bugs | **Break check**: [quality gates](references/quality-gates.md), Gate 3 |
| turn stories / acceptance criteria into tests, or report coverage per requirement | **Requirements**: [traceability](references/requirements-traceability.md) |
| contract tests from an OpenAPI spec, API coverage | **Contracts**: [OpenAPI contracts](references/openapi-contracts.md) |
| a review of test code or a framework | **Review**: use the `test-reviewer` skill |

## Build workflow

Follow the phases in order. One short status line per phase.

### Phase 1: Discovery
Read [discovery](references/discovery.md) and ask its questions, skipping what is known:
- Round 1 (AskUserQuestion): project type, login (none / password / password + 2FA), database, CI.
- Round 2 (AskUserQuestion): extras (accessibility, cross-browser, visual), roles (and which use 2FA), session strategy,
  reporter.
- One short message for the rest: URLs, folder and name, API spec, key flows. Never ask for passwords in the chat.

Defaults when the user does not care: login yes, role `user`, one login per run, no 2FA, no database, GitHub CI,
HTML report, Chromium, no visual tests, accessibility yes.

### Phase 2: Set up the project
Read [project setup](references/scaffolding.md). Write the files for the chosen options, install, then run the
static checks. They must pass before you write tests.

### Phase 3: Explore the real system
Never guess locators, messages or response shapes.
- **UI**: the Playwright MCP browser if the user has it; otherwise `playwright codegen <url>`, or a short temporary
  spec that opens each page and saves its accessibility snapshot. Record exact validation messages and test ids.
- **Login**: which roles exist, MFA type, session lifetime, SSO. Read [authentication](references/auth-advanced.md).
  The user fills in the test accounts.
- **API**: the OpenAPI spec if any (save it to `docs/`), otherwise real requests: status codes, bodies, error shapes.
- **DB**: tables and columns for the entities under test; a read-only user.

### Phase 4: Test plan
Read [test design](references/test-design.md) (and [traceability](references/requirements-traceability.md) when
requirements exist). Write a risk-based plan: P1 critical paths, P2 negative / validation / permissions per role,
P3 edge cases; 10-15 cases, each with its layer (API / UI / DB) and requirement id. Fill `docs/requirements.csv`.
Show the plan and take feedback; in autonomous mode write `TEST_PLAN.md` and continue.

### Phase 5: Implement in vertical slices
One flow at a time: page objects / services / schemas / builders, fixtures, specs (tagged with requirement ids),
run, read failures from traces, fix root causes. Guides by topic:
- [Playwright UI](references/playwright-ui.md) · [Playwright API](references/playwright-api.md) ·
  [Jest API](references/jest-axios-api.md) · [database](references/db-verification.md)
- [Roles, sessions, MFA, SSO](references/auth-advanced.md) · [contracts](references/openapi-contracts.md)
- [Visual, accessibility, cross-browser](references/visual-a11y-cross-browser.md)
- [Structure](references/architecture.md) · [lint and TS](references/lint-format.md) ·
  [reports](references/reporting.md) · [pipelines](references/ci.md)

### Phase 6: Verify (mandatory)
Read [quality gates](references/quality-gates.md) and run every gate that applies:
1. Static: format, type-aware lint, `tsc`
2. Each new spec file; failures diagnosed from traces
3. Break check on the P1 flows. Fix every break no test noticed, list the others
4. All tests, then stability (every test 3 times, no retries). Any flaky result = not done
5. Visual and accessibility suites, when the project has them
6. Requirements matrix: every P1 requirement verified, or listed as a gap with the reason

### Phase 7: Independent review
Delegate a review to the `testproof-reviewer` agent if it is available (read-only); otherwise run the
`test-reviewer` skill on the project, as a read-only subagent when your environment supports it.
Fix every Blocker and Major, repeat the stability run, list what was fixed and what was consciously left.

### Phase 8: Report
Use the final report format in [quality gates](references/quality-gates.md): what was built, evidence (command
output), bugs found in the app, what is not covered and why, reviewer outcome, next steps (CI secrets).

## Non-negotiable rules

1. **Locators**: role / label / text / test id, observed in the real app. No XPath, generated classes, nth-child chains.
2. **Waiting**: auto-waiting, web-first assertions, `expect.poll`. Never sleeps, `networkidle`, `waitForSelector`, `force`.
3. **Assertions prove behaviour**: business outcomes; for APIs exact status + schema + meaningful values.
4. **Independence**: unique data per test, setup through API / fixtures, cleanup in teardown, parallel-safe.
5. **Layers**: tests assert; page objects and services act; SQL in queries; settings only via `src/config/env.ts`.
6. **Never weaken a test to pass**: no added waits, retries, `.skip`, looser matchers or higher diff tolerances.
7. **Hygiene**: strict TS, no `any`, `@ts-ignore`, `.only`, `console.log`, secrets in code or reports.
8. **Evidence over claims**: report only what you ran and saw; say exactly what could not be run and why.
9. **Never automate third-party login pages, CAPTCHAs or real phones**: use test tenants, test keys, sandboxes.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Invalid configuration at start | Fill in the settings file; in CI set the values in [pipelines](references/ci.md) |
| `Cannot navigate to invalid URL` | Run from the project root (Playwright found no config) or pass `-c <config>` |
| Login works in setup but not per worker | The test-id attribute must match the app in every browser context |
| Tests late in a long run land on login | Session expired mid-run: [authentication](references/auth-advanced.md) |
| MFA code rejected | Wrong secret (base32 text behind the QR code) or clock drift; one login per account at a time |
| Screenshots differ on a developer machine only | Compare them only in the pinned Docker image |
| Uncaught exceptions in the page | App bug, or a third-party script: ignore only the third-party ones |
| API calls lose the base path | Paths are relative (`'users'`), the API address keeps its trailing slash |
| Schemas fail on real responses | Spec drift: [OpenAPI contracts](references/openapi-contracts.md) "Spec drift" |
