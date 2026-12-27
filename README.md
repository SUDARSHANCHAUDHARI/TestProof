# TestProof

[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Claude%20Code-blueviolet)
![Target](https://img.shields.io/badge/target-Playwright%20%2F%20Jest-brightgreen)

> Build a Playwright or Jest test suite, then prove that its tests catch real bugs.

**TestProof** is a Claude Code plugin for test automation. It builds, migrates, triages and reviews test suites,
and checks every result with quality gates.

## Table of Contents

- [Overview](#overview)
- [What It Does](#what-it-does)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Commands](#commands)
- [Try the Demo](#try-the-demo)
- [How It Works](#how-it-works)
- [Plugin Structure](#plugin-structure)
- [Troubleshooting](#troubleshooting)
- [Requirements](#requirements)
- [Documentation](#documentation)
- [Credits](#credits)
- [License](#license)
- [About](#about)

## Overview

A green test run does not show that the tests work. A test without a real check stays green when the app is broken.

TestProof breaks the app on purpose, one thing at a time, and lists the breaks no test noticed. The app and the tests
are not changed.

## What It Does

1. Builds a test project: Playwright for UI and API, or Jest for API only
2. Moves Selenium, Cypress and WebdriverIO tests to Playwright
3. Proves that the tests notice a broken app, and scores them
4. Finds tests that can never fail: missing `await`, checks that are always true, dropped errors
5. Groups the failures of a red CI run by cause
6. Remembers every run and ranks the flaky tests, worst first
7. Generates contract tests from an OpenAPI spec
8. Shows which requirements have no test
9. Reviews test code, read-only, with fixes and a scorecard
10. Puts every result on one HTML page, with what is missing or outdated

## Installation

With Claude Code 2.1.275 or later, one line is enough:
```
/plugin install testproof --marketplace SUDARSHANCHAUDHARI/TestProof
```

On an older version, use two steps.

**Step 1: Add the marketplace**
```
/plugin marketplace add SUDARSHANCHAUDHARI/TestProof
```

**Step 2: Install the plugin**
```
/plugin install testproof
```

Without the plugin system, clone the repo and run `./install.sh` (`--help` lists the options). This installs the
skills and the agent, not the `/testproof:` commands.

A smaller [directory edition](directory/testproof/README.md) is made for the Claude plugin directory: guides, commands
and the reviewer, without the scripts and templates.

## Quick Start

Use a command, or ask in your own words:

**1. Build a test project**
```
/testproof:setup
```
Answer a few questions about the app. Passwords go into `.env`, never into the chat.

**2. Prove that the tests work**
```
/testproof:prove
```
You get a score and a list of the breaks no test noticed.

**3. Understand a red run**
```
/testproof:triage
```
You get a short list of causes, and the flaky tests.

## Commands

| Command | Description |
|---|---|
| `/testproof:setup` | Build a test project, or extend an existing one |
| `/testproof:prove` | Break the app on purpose and list the breaks no test noticed |
| `/testproof:triage` | Group the failures of a red run by cause |
| `/testproof:flakes` | Rank the flaky tests, worst first |
| `/testproof:migrate` | Move Selenium, Cypress, WebdriverIO or Protractor tests to Playwright |
| `/testproof:review` | Review test code, read-only, with fixes and a scorecard |
| `/testproof:evidence` | Put every result on one HTML page |

Everything also works without a command, for example "Do my tests catch real bugs?". Contract tests and the
requirements matrix have no command of their own: ask for them. [DOCUMENTATION.md](DOCUMENTATION.md) has examples.

## Try the Demo

`demo/` is a small shop with good tests and weak tests:

```
cd demo
npm install
npx playwright install chromium
npm run prove:good
npm run prove:weak
```

Both sets of tests are green on the working shop. The weak ones stay green on a broken one too.

## How It Works

```
Build ──► questions ──► project ──► explore the app ──► test plan ──► tests ──► gates ──► review ──► report

Prove ──► normal run ──► break one thing ──► run the tests that use it ──► noticed or missed ──► score
```

- **testproof** (skill): does the work and runs the gates
- **testproof-reviewer** (agent): reviews the tests with fresh eyes and never edits files
- **test-reviewer** (skill): the same review where agents are not available

The proof run reaches only your own computer unless you name another host, and it blocks writes to the app while
something is broken. Never point it at production. Read its
[safety notes](DOCUMENTATION.md#the-proof-run) before you use another host.

## Plugin Structure

```
TestProof/
├── .claude-plugin/
│   ├── plugin.json              # Plugin manifest
│   └── marketplace.json         # Marketplace manifest
├── commands/                    # /testproof:setup|prove|triage|flakes|migrate|review|evidence
├── skills/
│   ├── testproof/               # Main skill: guides, scripts and project templates
│   └── test-reviewer/           # Read-only review
├── agents/                      # testproof-reviewer
├── demo/                        # Small shop with good and weak tests
├── scripts/update-manifest.mjs  # Updates the template list
├── tests/                       # npm test
├── install.sh                   # Install without the plugin system
├── DOCUMENTATION.md
├── SECURITY.md
└── LICENSE
```

## Troubleshooting

**`Invalid environment configuration`**: fill in `.env`, starting from `.env.example`.

**`Cannot navigate to invalid URL`**: run the command from the root of the test project.

**A visual test fails only on your computer**: screenshots are compared in Docker. Use `npm run test:visual`.

**The proof run refuses your test environment**: only this computer is allowed by default. Name the host with
`--allow-host <host>`.

## Requirements

- [Claude Code](https://claude.ai/code) installed and authenticated
- Node.js 20 or newer for the test projects, 22 or newer to work on the plugin
- Docker, only for visual tests
- No MCP servers and no API keys

## Documentation

For all features, options and guides, see [DOCUMENTATION.md](DOCUMENTATION.md).

## Credits

Based on [qa-automation-pro-skill](https://github.com/nickeynikolovv/qa-automation-pro-skill) by
Nikolay Nikolov, used under the MIT License. The original copyright notice is kept in
[LICENSE](LICENSE).

## License

MIT. See [LICENSE](LICENSE).

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
