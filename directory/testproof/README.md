# TestProof (directory edition)

Senior-level test automation with evidence, for Playwright + TypeScript and Jest + Axios: build a suite, migrate an
old one, triage red runs, and review test code.

This edition holds guides, commands and a read-only reviewer. Claude does the work by following them, under your
permission settings.

## What is in it

- Skills: [`testproof`](skills/testproof/SKILL.md) (build, extend, migrate, triage) and
  [`test-reviewer`](skills/test-reviewer/SKILL.md) (read-only review with a scorecard)
- Agent: [`testproof-reviewer`](agents/testproof-reviewer.md)
- Commands:

| Command | What it does |
|---|---|
| `/testproof:setup` | Claude writes a test project, or extends yours |
| `/testproof:migrate` | Move a Selenium, Cypress, WebdriverIO or Protractor suite to Playwright |
| `/testproof:triage` | Group the failures of a red run by cause |
| `/testproof:flakes` | Rank flaky tests from the result files you give |
| `/testproof:prove` | Manual spot check: break one response at a time and see whether tests notice |
| `/testproof:review` | Review the tests |
| `/testproof:evidence` | Summarise the latest results on one page |

## Limits

- Claude writes the test files by hand, and reads results and writes the summaries itself. No check here is an
  automatic gate.
- The break check is manual and covers only what you try.
- Tests that cannot fail are found by reading, not by a tool.

A larger edition with its own tools is on the
[project page](https://github.com/SUDARSHANCHAUDHARI/TestProof). Use one of the two, not both: they share a name.

## Data

- **Reads:** your project, test results, the app under test and, if you set it up, its test database. These can contain
  personal data, so use test accounts and test data.
- **Stores:** tests, saved login sessions, reports, traces and screenshots, in your project until you delete them.
- **Sends:** tests send requests to the app and services you configure. A pipeline you commit runs at your CI provider
  and stores its reports there. The [privacy policy](PRIVACY.md) lists every case.
- **Publisher:** receives nothing.

## Support

Questions and bugs: [GitHub issues](https://github.com/SUDARSHANCHAUDHARI/TestProof/issues).

## License

MIT. Based on [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by Nikolay
Nikolov. The original copyright notice is kept in [LICENSE](LICENSE).
