# Visual regression, accessibility and cross-browser

## Visual regression (optional)

Screenshots differ between operating systems (fonts, anti-aliasing), so baselines are created and compared only
inside one pinned environment, the official Playwright image `mcr.microsoft.com/playwright:v<installed version>-noble`.
Run the screenshot tests inside that image, in CI as the job's container or on a machine with Docker. Keep them in
their own `visual` project that only runs there, so a normal test run never compares screenshots on a developer
machine. Create or update baselines with `--update-snapshots` inside the same image, then review the PNGs in the diff.

Rules:
- Few, stable screenshots of key states (page or component), not every page. Prefer element screenshots.
- Mask dynamic content (`mask: [locator]`: dates, avatars, ads, carousels); animations and caret are disabled.
- Tolerance is `maxDiffPixelRatio: 0.01`. Do not raise it to pass: a 1% budget on a full page already hides small
  regressions. Mask or crop instead.
- Updating a baseline is a code change: the PR shows the new PNG; review it as such.
- Test data must be fixed (seeded account, stubbed third parties), or the screenshot is flaky by design.

## Accessibility

`tests/a11y/key-pages.spec.ts` scans each key page (WCAG 2.0/2.1 A and AA via axe-core), attaches a Markdown
report, and fails on serious or critical violations that are not in `known-violations.ts`.
- Add each key page with a `ready` locator, so the scan runs on the rendered page, not a spinner.
- Checks axe could not decide (often colour contrast) are listed in the report and don't fail the test: look at them
  yourself and tell the user.
- Accept a known issue only with a ticket id in `known-violations.ts`; remove the entry when fixed.
- Scan states too (open modal, error messages shown): automated checks find about a third of WCAG issues. Keep
  manual checks for keyboard flow, focus order and screen-reader wording in the test plan.

## Cross-browser and mobile

Projects: chromium, firefox, webkit, mobile-chrome (Pixel 7), mobile-safari (iPhone 14). Install those browsers
with Playwright's `install` command before the first run.
- Run everything on chromium on each PR; run all projects nightly or before release (`--project` filter), or
  tag the cross-browser-relevant tests and run them with `--grep @cross`.
- A failure in one browser only: compare traces between projects. Real browser differences are app bugs;
  do not branch tests per browser except for documented platform behaviour (`test.skip(browserName === ...)`
  with a reason).
- Mobile projects emulate viewport, touch and user agent; they are not real devices.
