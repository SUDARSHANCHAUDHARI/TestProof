# Project setup (Phase 2)

This edition has no generator and no templates: you write each file, for the options from discovery only.
Use the layout in [architecture](architecture.md).

## Before writing

- Pick an empty folder (a subfolder such as `e2e/` inside an app repository is fine).
- Never overwrite an existing file without showing the list to the user and getting a yes. Keep an existing README
  and append to an existing `.gitignore`.

## Files

| File | Content |
|---|---|
| `package.json` | the project's tasks: `test`, `lint`, `format`, `format:check`, `typecheck` (no output files) and `check` (all static checks) |
| `tsconfig.json`, `eslint.config.mjs`, Prettier config | see [lint and TS](lint-format.md) |
| `playwright.config.ts` or `jest.config.mjs` | see below, and [Jest API](jest-axios-api.md) |
| `src/config/env.ts` | the one module that reads settings and validates them with zod; it fails at start and names what is missing |
| example settings file | every setting with an empty value, committed; the real file is git-ignored |
| `.gitignore` | the real settings file, the saved sessions folder, `reports/`, `playwright-report/`, `test-results/`, `node_modules/` |
| `docs/requirements.csv` | `id,title,priority,source` |
| `README.md` | how to configure the tests and start them |

## Playwright config essentials

`defineConfig` and `devices` come from Playwright's test module.

```ts
import { env } from './src/config/env';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.CI,
  retries: env.CI ? 2 : 0,
  reporter: [
    ['list'],
    ['junit', { outputFile: 'reports/junit.xml' }],
    ['json', { outputFile: 'reports/results.json' }],
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL: env.BASE_URL,
    testIdAttribute: env.TEST_ID_ATTRIBUTE,
    // With a login, a trace records request bodies and cookies: keep it off in CI.
    trace: env.CI ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    { name: 'chromium', use: devices['Desktop Chrome'], dependencies: ['setup'] },
  ],
});
```

## Fixtures and login

- One `src/fixtures/index.ts` that extends `test` with: a `role` option, the saved session of that role (or a
  per-worker `sessions` fixture), page objects, API clients and test data with teardown.
- Wrap the built-in `page` fixture so a test fails on an uncaught page error, with `failOnPageErrors` and
  `ignoredPageErrors` options.
- A `logIn(page, role)` helper used by the setup project and the per-worker fixture.

## Check the skeleton

Tell the user which test tools and browsers the project needs, and get a yes before it gets them. Tools used only for
testing belong with the development tools in `package.json`. Format once, then do the static check. It must pass
before you write tests. Fix errors in what you wrote; do not disable rules.
