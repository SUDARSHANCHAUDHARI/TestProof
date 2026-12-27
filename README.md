# TestProof

A Claude Code plugin for test automation: build a Playwright or Jest suite, then prove that its
tests catch real bugs.

**Status:** in development. Features arrive through pull requests, and this page lists only what is
already on `main`.

## Usage

In Claude Code:

```
/plugin marketplace add SUDARSHANCHAUDHARI/TestProof
/plugin install testproof@testproof
```

Without the plugin system, clone the repo and run `./install.sh` (`--help` lists the options).

Then ask for what you need:

- "Set up Playwright tests for my app": plans, builds and checks a test project
- "Move my Cypress tests to Playwright"
- "Why is my CI run red?": groups failures by cause and finds flaky tests
- "Generate contract tests from this OpenAPI spec"
- "Which requirements have no test?"
- "Review my tests": a read-only review with fixes and a scorecard

## Credits

Based on [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by
Nikolay Nikolov, used under the MIT License. The original copyright notice is kept in
[LICENSE](LICENSE).

## Author

Sudarshan Kishor Chaudhari, [SudarshanTechLabs](https://sudarshantechlabs.com/)

## License

MIT. See [LICENSE](LICENSE).
