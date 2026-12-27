# TestProof (directory edition)

Senior-level test automation with evidence, for Playwright + TypeScript and Jest + Axios: build a suite, migrate an
old one, triage red runs, and review test code.

This is the edition for the Claude plugin directory. It holds guides, commands and a read-only reviewer only. It
contains no programs, hooks or MCP servers. Claude writes the files and runs your project's own tools, under your
permission settings.

## What is in it

- Skills: [`testproof`](skills/testproof/SKILL.md) (build, extend, migrate, triage) and
  [`test-reviewer`](skills/test-reviewer/SKILL.md) (read-only review with a scorecard)
- Agent: [`testproof-reviewer`](agents/testproof-reviewer.md)
- Commands:

| Command | What it does here |
|---|---|
| `/testproof:setup` | Claude writes a test project, or extends yours |
| `/testproof:migrate` | Move a Selenium, Cypress, WebdriverIO or Protractor suite to Playwright |
| `/testproof:triage` | Group the failures of a red run by cause |
| `/testproof:flakes` | Rank flaky tests from the result files you give |
| `/testproof:prove` | Manual spot check: break one response at a time and see whether tests notice |
| `/testproof:review` | Review the tests |
| `/testproof:evidence` | Summarise the latest results on one page |

## What this edition leaves out

The full plugin has programs that this edition does not:

- The project templates and the generator. Here Claude writes the files by hand.
- The scored proof run with its local proxy and write blocking. Here the break check is manual and covers only what
  you try.
- The code audit for tests that cannot fail. Here Claude looks for them by reading.
- The triage, flake history, requirements matrix, HTML evidence page and OpenAPI generator scripts. Here Claude does
  the reading and writes the summaries; nothing of that is a gate that runs on its own.
- The application explorer, the legacy inventory, the visual test runner and the demo app.

## The full plugin

The full TestProof installs from its GitHub marketplace. See the
[package documentation](https://github.com/SUDARSHANCHAUDHARI/TestProof#readme). Install one of the two editions, not
both: they share the name `testproof`.

## Requirements

Claude Code, Node.js for your test project, and Docker only for visual tests.

## Data

- **Reads:** your project, test results, the app under test and, if you set it up, its test database. These can contain
  personal data, so use test accounts and test data.
- **Stores:** tests, saved login sessions, reports, traces and screenshots, in your project until you delete them.
- **Sends:** tests send requests to the app and services you configure. A pipeline you commit runs at your CI provider
  and stores its reports there. Installing test tools downloads them from package and container registries.
- **Publisher:** receives nothing.

## Privacy and support

[Privacy policy](PRIVACY.md). Questions and bugs:
[GitHub issues](https://github.com/SUDARSHANCHAUDHARI/TestProof/issues).

## License

MIT. Based on [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by Nikolay
Nikolov. The original copyright notice is kept in [LICENSE](LICENSE).
