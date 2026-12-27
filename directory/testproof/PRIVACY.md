# Privacy policy: TestProof, directory edition

Last updated: 28 December 2026.

This policy covers the files in this folder. The full TestProof plugin, installed from GitHub, is a different package.

## Summary

The plugin is a set of text instructions for Claude. It has no program, hook, MCP server, server or account of its
own. The publisher receives no data from it: no telemetry, no analytics, no crash reports.

## What Claude reads when you use it

Only what your task needs, with the tools and permissions you give Claude:

- Files of your project: test code, configuration, documentation, the old suite during a migration, and git status,
  diffs and history.
- Test results: reports, logs, traces and screenshots, including CI result files you point Claude to.
- Your test application: pages, API responses and, if you set up database checks, database tables and rows.
- Your requirements and API specification, if you give them.

These can contain personal data, for example names or email addresses in test data. Use test accounts and test data.

## Test logins

The tests need your test accounts. You put them in a git-ignored settings file, usually `.env`, on your computer and in
your CI secret store. The instructions tell Claude not to ask for passwords in the chat and not to open or print that
file. This is an instruction, not a technical block. Do not use production or personal accounts.

## What is written on your computer

In your project: test code and configuration, a test plan, requirement lists, migration notes, CI pipeline files, saved
login sessions (`.auth/`), and reports, traces, screenshots and summaries (`reports/`, `playwright-report/`,
`test-results/`). Sessions, traces and reports can hold sensitive data. They stay until you delete them.

## Where data goes

- **Anthropic**: what Claude reads is processed by the Claude service you use, under your agreement with Anthropic.
- **Your application and its services**: the tests send requests to the addresses you configure, including a test
  identity provider, mail sandbox or database if you set them up.
- **Your CI provider**: if you commit a pipeline, your tests and their reports run and are stored there. Reports of a
  public repository can be downloaded by others. The same holds for a report you publish, for example to GitHub or
  GitLab Pages.
- **Package registries and container images**: installing test tools or a Playwright image downloads them from the
  provider you use. Claude says so first.

Other tools you connected yourself, such as a browser MCP server, follow their own terms.

The plugin itself sends nothing to the publisher or to any other service.

## Contact

[GitHub issues](https://github.com/SUDARSHANCHAUDHARI/TestProof/issues). Do not include passwords or personal data in
an issue.
