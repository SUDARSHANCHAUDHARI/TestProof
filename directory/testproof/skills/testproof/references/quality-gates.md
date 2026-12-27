# Quality gates: how the work is checked

Never report work as done on the strength of "it compiles" or "it passed once". Run the gates, read the
output, fix root causes, and report the evidence. Each gate is a command in the user's project or a step you do
by hand. Say which kind it was.

## Gate 1: static (after setup, after every change)

Run the project's `check` script (format check, type-aware lint, `tsc --noEmit`). All must pass. Lint or type errors
in code you wrote are your bugs: fix them, do not disable rules.

Then search the tests by reading them for what the tools miss: assertions that are always true, assertions inside
a `catch` or an `if`, tests with no assertion, and `.only`.

## Gate 2: behaviour (after implementing a flow)

```bash
playwright test tests/<area>/<file>.spec.ts      # or: jest tests/<area>/<file>.test.ts
```
- Read failures: Playwright trace / error context; Jest matcher output.
- State the root cause before changing code. Classify: test bug, environment/data, or application bug.
- Application bug: report it (title, steps, expected, actual, evidence) and pin it with a characterisation test
  tagged `@known-bug` (see [Playwright UI](playwright-ui.md)). Never weaken, skip, or `test.fail()` it away.

## Gate 3: break check (do the tests notice a broken app?)

A test that stays green while the app is broken proves nothing. This is a manual spot check of the P1 flows, not a
scored or complete mutation run: say so in the report.

**Safety first.** Only a test environment the user confirmed, never production. Tests still write what they always
write. Make every break temporary, and check with `git diff` that none is left behind.

For one break at a time:
1. Run the chosen test unchanged. It must pass, or the check means nothing.
2. Break one thing. For UI tests, add a temporary `page.route` in the test that replaces one response:
   ```ts
   await page.route('**/api/cart', (route) => route.fulfill({ status: 500, json: { message: 'break check' } }));
   ```
   Other breaks: a wrong number or text (`route.fetch()`, then change the body), an empty list, a write that reports
   success but never reaches the server (`route.fulfill` without forwarding it).
3. Run the test again. Red means **noticed**. Green means **missed**: add or strengthen an assertion.
4. Remove the break, run once more, confirm green.

Where a response cannot be intercepted (API tests, logic inside the browser), temporarily change the expected value
or the input and confirm the test fails with a clear message. That shows the assertion can fail, not that it catches
an app bug: report it separately.

- **Default-state trap**: if the page already shows the expected result before the action (list already sorted A-Z,
  checkbox already checked, field already empty), the test passes even when the action is broken. Start from a
  different state first, or also assert that the state changed.

## Gate 4: stability (before calling it done)

```bash
playwright test                                        # all tests
playwright test --repeat-each 3 --retries 0 --workers 4
```
Jest has no repeat option: run the suite three times. Any failure in any repetition = flaky = not done. Fix the cause
(data collision, non-unique locator, missing wait-for-condition, order dependency), never with a sleep or retries.

## Gate 5: self-review checklist

UI
- [ ] Every locator is role/label/text/test-id based and was observed in the real app
- [ ] No hard waits, `force`, `networkidle`, `waitForSelector`, snapshot assertions
- [ ] Page objects contain no assertions; tests assert business outcomes
- [ ] Login handled once (storageState); login tests start logged out

API
- [ ] Every response: explicit status + schema validation + meaningful value checks
- [ ] Negative cases: validation, 401, 403/404, conflicts where relevant
- [ ] Relative endpoint paths; no secrets logged; created data cleaned up

DB
- [ ] Read-only, parameterised, SQL in `src/db/queries`, polled when asynchronous, pool closed

General
- [ ] Tests independent, parallel-safe, unique data, no order dependency
- [ ] Names describe behaviour; tags on critical tests
- [ ] No `any`, `@ts-ignore`, `.only`, commented-out tests, `console.log`
- [ ] README accurate (commands, settings)

## Gate 6: independent review

Run the `test-reviewer` skill on the diff (read-only, as a subagent when possible). Address every Blocker and Major
finding, re-run Gate 4, and list in the final report which findings were fixed and which were consciously left (why).

## Final report format

```
Built: <stack> for <app>, <n> tests (<P1>/<P2>/<P3>), tags: @smoke <n>
Evidence: check script passed (format, lint, types); tests <n>/<n>; stability x3 with 0 failures
Break check (manual): <n> breaks tried, <noticed>, <missed>, what was not tried
Bugs found in the app: <list with evidence> (each pinned by a @known-bug characterisation test)
Not covered (and why): <list>
Reviewer: <n> findings, <fixed>, <left with reason>
Next steps: <CI secrets to set, cross-browser, visual, perf>
```
