# TestProof: Full Documentation

This document covers everything needed to use TestProof. See [README.md](README.md) for a quick overview.

---

## Table of Contents

1. [Installation](#installation)
2. [Commands](#commands)
3. [What You Can Ask For](#what-you-can-ask-for)
4. [Skills and Agent](#skills-and-agent)
5. [Commands in a Generated Project](#commands-in-a-generated-project)
6. [Quality Gates](#quality-gates)
7. [The Proof Run](#the-proof-run)
8. [Flaky Tests](#flaky-tests)
9. [The Evidence Page](#the-evidence-page)
10. [Existing Projects](#existing-projects)
11. [Reference Guides](#reference-guides)
12. [Developing the Plugin](#developing-the-plugin)

---

## Installation

```
/plugin marketplace add SUDARSHANCHAUDHARI/TestProof
/plugin install testproof
```

Without the plugin system, clone the repo and run the installer:

| Command | Installs into |
|---|---|
| `./install.sh` | `$CLAUDE_CONFIG_DIR`, or `~/.claude` when it is not set |
| `./install.sh --project <dir>` | `<dir>/.claude`, to share with a team |
| `./install.sh --link` | the same places, as links to this repo |
| `./install.sh --uninstall` | removes TestProof again (add `--project <dir>` for a project) |

The installer stops without changing anything when a skill or agent with the same name is not from TestProof.

## Commands

| Command | You can add | What you get |
|---|---|---|
| `/testproof:setup` | App URL or what to test | A test project with tests that passed the gates |
| `/testproof:prove` | Test files or `prove` options | A score and the breaks no test noticed. Changes no tests |
| `/testproof:triage` | Result files or a CI run | Failures grouped by cause, with the fix for each |
| `/testproof:flakes` | Result files, oldest first | The flaky tests, worst first |
| `/testproof:migrate` | Folder of the old tests | An inventory first, then Playwright tests area by area |
| `/testproof:review` | Files, folder or branch | Findings with fixes and a scorecard. Never edits files |
| `/testproof:evidence` | Output file | One HTML page with every result |

The commands come with the plugin. `install.sh` installs only the skills and the agent, so there you ask in your own
words.

## What You Can Ask For

| Goal | Example |
|---|---|
| Build | "Set up Playwright tests for my app" |
| Extend | "Add tests for the checkout to this project" |
| Migrate | "Move my Cypress tests to Playwright" |
| Triage | "Why is my CI run red?" |
| Prove | "Do my tests catch real bugs?" |
| Requirements | "Which requirements have no test?" |
| Contracts | "Generate contract tests from this OpenAPI spec" |
| Review | "Review my tests" |

A build asks about the project first: type (UI, UI and API, or API only), login, database, CI, extras, roles and
reports. It never asks for a password in the chat. Passwords go into the `.env` file of your project.

| Project type | Stack |
|---|---|
| UI, or UI and API | Playwright + TypeScript |
| API only | Jest + Axios + TypeScript |

## Skills and Agent

| Name | Type | What it does |
|---|---|---|
| `testproof` | Skill | Builds, migrates, triages, proves and reports |
| `test-reviewer` | Skill | Reviews test code. Never edits files |
| `testproof-reviewer` | Agent | The same review, by a separate agent with fresh eyes |

## Commands in a Generated Project

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run check` | Static checks |
| `npm run verify` | Static checks, tests and repeat runs |
| `npm run prove` | Breaks the app on purpose and scores the tests |
| `npm run triage` | Groups failed tests by likely cause |
| `npm run flakes` | Adds the last run to the history and ranks the flaky tests |
| `npm run trace` | Requirements matrix |
| `npm run evidence` | Writes `reports/evidence.html` |

Some projects have more, such as `npm run gen:api` with an OpenAPI spec and `npm run test:visual` with
screenshot tests. The README of the generated project lists what it has.

## Quality Gates

| Gate | Question |
|---|---|
| 1. Static | Is the code formatted, typed and free of known bad patterns? Can every test fail? |
| 2. Behaviour | Does each new test pass, and is the cause of each failure known? |
| 3. Proof | Do the tests notice a broken app? |
| 4. Stability | Do the tests pass every time, without retries? |
| 5. Self-review | Does the code follow the checklist? |
| 6. Independent review | What does a reviewer with fresh eyes find? |

To accept a finding of the code audit, write `// audit-ignore: <why>` on its line or the line above. Without a
reason it does not count.

## The Proof Run

```
npm run prove -- --list
npm run prove -- --allow-write /api/login
```

The first command shows what would be broken. The second breaks one thing at a time: server errors, wrong numbers,
wrong text, empty lists, lost writes and dead buttons. The app and the tests are not changed.

| Result | Meaning |
|---|---|
| Missed | The app was broken and every test stayed green. Add or strengthen a check |
| Not judged | No verdict, with the reason. It does not count in the score |

| Option | Meaning |
|---|---|
| `--allow-host <host>` | Also run against this test environment. The default is this computer only |
| `--allow-write <path>` | Let writes to this path through while something is broken, such as the login |
| `--kinds <a,b>` | Only these breaks: `error`, `numbers`, `text`, `empty`, `lost-write`, `dead-button` |
| `--skip <text>` | Leave out breaks whose description contains this text |
| `--max <n>` | Try at most this many breaks (default 40) |
| `--min-score <n>` | Exit with 1 when the score is lower |

**Safety:** never point it at production. Writes are blocked while something is broken, but only for traffic to
`BASE_URL` and `API_URL`. If a page calls another address directly, those writes are not blocked. The first and
last run break nothing, so they write what your tests always write.

**Limits:** it breaks HTTP answers and buttons, not logic inside the browser. Logins that check the exact address,
such as SSO redirects, do not work through it.

## Flaky Tests

A test counts as flaky when it:

- failed and then passed in the same run
- failed and passed on the same commit
- changed between pass and fail three times or more

A test that passed and now fails is broken, not flaky, and is listed on its own. The history is in
`reports/history.jsonl` and keeps the last 100 runs. `reports/` is not in git, so keep that file in your CI cache if
you want a history there.

## The Evidence Page

`npm run evidence` writes one HTML page with the gate results, the last test run, the proof run, the flaky tests, the
code audit and the requirements. Evidence that is missing, or older than the code, is shown that way and never counts as good.
The page works offline. It shows test names and causes, not error messages, because those may hold data from your app.

## Existing Projects

The tools also work in a project TestProof did not build. Ask for what you need, and Claude runs them from the
plugin folder. Nothing has to be copied into your project.

## Reference Guides

The skill reads these when it needs them. They are also useful on their own:

| Topic | Guide |
|---|---|
| First questions and choice of stack | [discovery.md](skills/testproof/references/discovery.md) |
| Building the project | [scaffolding.md](skills/testproof/references/scaffolding.md) |
| Structure | [architecture.md](skills/testproof/references/architecture.md) |
| Test plan | [test-design.md](skills/testproof/references/test-design.md) |
| UI tests | [playwright-ui.md](skills/testproof/references/playwright-ui.md) |
| API tests with Playwright | [playwright-api.md](skills/testproof/references/playwright-api.md) |
| API tests with Jest | [jest-axios-api.md](skills/testproof/references/jest-axios-api.md) |
| Roles, sessions, 2FA and SSO | [auth-advanced.md](skills/testproof/references/auth-advanced.md) |
| Database checks | [db-verification.md](skills/testproof/references/db-verification.md) |
| OpenAPI contracts | [openapi-contracts.md](skills/testproof/references/openapi-contracts.md) |
| Visual, accessibility and cross-browser | [visual-a11y-cross-browser.md](skills/testproof/references/visual-a11y-cross-browser.md) |
| Requirements | [requirements-traceability.md](skills/testproof/references/requirements-traceability.md) |
| Migration | [migration.md](skills/testproof/references/migration.md) |
| CI pipelines | [ci.md](skills/testproof/references/ci.md) |
| Red runs and flaky tests | [ci-triage.md](skills/testproof/references/ci-triage.md) |
| Quality gates | [quality-gates.md](skills/testproof/references/quality-gates.md) |
| Reports | [reporting.md](skills/testproof/references/reporting.md) |
| Lint and TypeScript | [lint-format.md](skills/testproof/references/lint-format.md) |

## Developing the Plugin

Needs Node.js 22 or newer.

```
npm install
npm test
```

After adding, renaming or removing a template, run `npm run manifest`.
