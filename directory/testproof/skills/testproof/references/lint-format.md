# Linting, formatting and TypeScript

## ESLint (flat config, `eslint.config.mjs`)

- ESLint's recommended JavaScript rules + the **recommendedTypeChecked** set of typescript-eslint with `projectService: true`.
  Type-aware rules are the point: they catch what breaks test suites.
- Key rules and why (names without a prefix come from typescript-eslint):

| Rule | Catches |
|---|---|
| `no-floating-promises` | missing `await` on actions/assertions: the #1 cause of flaky Playwright tests |
| `await-thenable` | `await` on non-promises (usually a wrong API assumption) |
| `no-misused-promises` | async callbacks where sync is expected (forEach with async) |
| `no-explicit-any` | untyped responses and helpers |
| `consistent-type-imports` | clean imports, no runtime import of types |
| `playwright/missing-playwright-await` | `expect(locator).toBeVisible()` without await |
| `playwright/no-wait-for-timeout`, `no-wait-for-selector`, `no-networkidle`, `no-force-option` | hard waits and hidden bugs |
| `playwright/prefer-web-first-assertions` | `expect(await x.isVisible())` |
| `playwright/no-conditional-in-test`, `no-conditional-expect` | tests whose path depends on state |
| `playwright/no-raw-locators`, `no-nth-methods` (warn) | CSS/XPath and positional locators |
| `jest/no-conditional-expect`, `expect-expect`, `no-focused-tests`, `require-top-level-describe` | weak or accidental Jest tests |

- Plugin rules apply to `tests/**` (and page objects/fixtures for Playwright).
- JS config files are linted without type information (`tseslint.configs.disableTypeChecked`).
- The Prettier compatibility config comes last, so ESLint never fights Prettier.
- Disabling a rule inline needs a reason: `// eslint-disable-next-line rule -- why`.

## Prettier

`.prettierrc.json`: single quotes, width 110, trailing commas, LF. `.prettierignore` excludes reports and lock files.
The project has two formatting tasks: `format` writes, `format:check` only verifies (CI). Format everything once at the start.

## TypeScript (`tsconfig.json`)

- `strict`, `noUncheckedIndexedAccess` (array access may be undefined: forces real checks), `noImplicitOverride`,
  `noUnusedLocals/Parameters`, `noEmit` (runners transpile; `tsc` only type-checks).
- `module: preserve` + `moduleResolution: bundler`: modern resolution without deprecated options.
- `paths` aliases (`@fixtures`, `@pages`, `@api`...); Playwright reads them natively, Jest via `moduleNameMapper`.

## One static check

One task named `check` covers the format check, lint and type check. CI does it before the tests.

## Optional: checks before each commit

If the team wants local enforcement, lint and format the changed files before each commit.
Keep CI as the source of truth; the local check is a convenience.
