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
- "Which flaky test should I fix first?": remembers every run and ranks the flaky tests, worst first
- "Generate contract tests from this OpenAPI spec"
- "Do my tests catch real bugs?": breaks the app on purpose, one thing at a time, and lists the breaks
  no test noticed
- "Which of my tests can never fail?": reads the code and finds missing `await`, assertions that are always true,
  dropped errors and checks that may be skipped
- "Which requirements have no test?"
- "Show me the evidence": one HTML page with every result, and what is missing or outdated
- "Review my tests": a read-only review with fixes and a scorecard

## Try the proof run

`demo/` is a small shop with good tests and weak tests:

```
cd demo
npm install
npx playwright install chromium
npm run prove:good
npm run prove:weak
```

Both sets of tests are green on the working shop. The weak ones stay green on a broken one too.

It runs only against your own computer unless you name another host, and it blocks writes while
something is broken. Never point it at production.

## Credits

Based on [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by
Nikolay Nikolov, used under the MIT License. The original copyright notice is kept in
[LICENSE](LICENSE).

## Author

Sudarshan Kishor Chaudhari, [SudarshanTechLabs](https://sudarshantechlabs.com/)

## License

MIT. See [LICENSE](LICENSE).
