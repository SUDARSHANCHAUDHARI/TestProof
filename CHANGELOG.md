# Changelog

All notable changes to TestProof will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased]

First version, 0.1.0. Not released yet.

### Added

- Plugin icon for the Claude plugin directory
- A guides-only edition for the Claude plugin directory in `directory/testproof/`, with its own privacy policy
- `testproof` skill: builds Playwright or Jest test projects, extends existing ones, migrates Selenium, Cypress
  and WebdriverIO suites, and maps requirements to tests. Based on
  [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by Nikolay Nikolov (MIT)
- Commands: `/testproof:setup`, `prove`, `triage`, `flakes`, `migrate`, `review` and `evidence`
- `test-reviewer` skill and `testproof-reviewer` agent: a read-only review with a scorecard
- `prove.mjs`: breaks the app one thing at a time and lists the breaks no test noticed
- Code audit that finds tests that can never fail
- `flakes.mjs`: remembers every run and ranks the flaky tests, worst first
- `evidence.mjs`: one HTML page with every result, and what is missing or outdated
- `demo/`: a small shop with good and weak tests
- `install.sh`: installs the skills and the agent without the plugin system
- Repository docs in the same layout as the other SudarshanTechLabs plugins

### Changed

- Plainer wording in the renderer, the visual test script and the reviewer report table, so the plugin directory
  scan does not mistake them for credential use. No change in behaviour
