# Discovery: what to ask, how to decide

Ask before building. The answers decide the stack and which files you write.
Two AskUserQuestion calls (max 4 questions each), then one short message for the free-text details. Skip
anything the user already said; when they do not care, use the default (bold).

## Round 1: the system under test (AskUserQuestion)

| Question | Options |
|---|---|
| What are we testing? | UI only / UI + API / API only |
| How do users log in? | No login / **Password** / Password + authenticator code (2FA) |
| Should tests verify data in a database? | **No** / PostgreSQL / MySQL |
| Which CI? | **GitHub Actions** / GitLab CI / None |

SMS or email codes, SSO: see [authentication](auth-advanced.md).

## Round 2: options (AskUserQuestion, only what applies)

| Question | Options |
|---|---|
| Which extras? (UI, multi-select) | **Accessibility suite** / Firefox, Safari and mobile / Visual regression (needs Docker) |
| Which test accounts (roles)? (UI + login) | **One user** / User + admin / Other (name them) |
| Do tests change account state, or are sessions short? (UI + login) | **No**: log in once per run / Yes: log in per worker |
| Which report? | **HTML + JUnit** / also Allure |

## Details (one plain message, only what is missing)

- With 2FA and several roles: which roles use it. Never assume all of them do.
- App address and API base address; must be a test environment.
- Project folder and name. Suggest both.
- OpenAPI/Swagger spec, if there is one, and the flows that matter most (P1 of the test plan).

Do not ask for passwords in the chat: the user adds the test accounts to the settings file after setup. Find the
test-id attribute by inspecting the app instead of asking.

## Decision matrix

| Situation | Stack | Why |
|---|---|---|
| Web UI only | Playwright + TS | Auto-waiting, isolation per test, traces, parallel by default |
| Web UI and its API | Playwright + TS for both | One runner, shared fixtures, API setup for UI tests, hybrid E2E |
| API only (no browser at all) | Jest + Axios + TS | Lightweight, no browser deps, familiar to backend devs, great matchers |
| API only, but the team already uses Playwright | Playwright `request` | One tool across teams beats the "ideal" tool |
| DB verification | Added to any of the above | Read-only checks of what the app persisted |

## Existing project instead of a new one

Do NOT set up a second framework over an existing suite. Instead:
1. Read `package.json`, the runner config, `tsconfig.json`, the lint config, a few specs and page objects.
2. Look for tests that cannot fail: missing `await`, assertions that are always true, swallowed errors, tests without
   an assertion. For a Selenium/Cypress/WebdriverIO suite, follow [migration](migration.md) instead.
3. Run its checks and tests to get a baseline (what passes, what is flaky).
4. Report the gaps (prioritised), agree with the user what to change, then add only the useful pieces
   (lint rules, fixtures pattern, schema validation, CI job) and adapt them.
5. Follow the project's existing conventions where they are reasonable; consistency beats taste.
