# Requirements to tests

## From requirements to a test plan

Input: user stories, acceptance criteria, a ticket export, a PRD. For each requirement:
1. Give it an id (use the ticket key: `AUTH-12`) and a priority (P1 = money, security, data loss, core flow).
2. Derive test cases with the techniques in test-design.md: one positive path, the negative cases that matter,
   boundaries for every limit, state transitions for workflows.
3. Decide the cheapest layer that proves it: API test for rules and data, UI test only for what the user does.
4. Write the list into `docs/requirements.csv` (`id,title,priority,source`) and the plan into the PR.

Ambiguous acceptance criteria are questions for the user or the product owner, not guesses. List them.

## Linking tests

Tag every test with the requirement ids it proves:
```ts
test('locks the account after 5 wrong passwords', { tag: ['@AUTH-12'] }, async ({ loginPage }) => { ... });
test.describe('checkout', { tag: '@CHK-3' }, () => { ... });      // applies to every test inside
it('rejects a duplicate email @USERS-7', async () => { ... });     // Jest: in the name
```

## The matrix

Write `reports/traceability.md` from `docs/requirements.csv`, the tags in the test files and the latest result file.
Status per requirement: VERIFIED (tests exist and passed in that run), FAILING, KNOWN BUG (a `@known-bug` test passed,
so the app still breaks the requirement), NOT RUN (tests exist, no result), NOT COVERED. Also list orphan tags (ids not
in the CSV) and untagged tests. Say which result file you used and when it was written. This is a report you compile by
reading, not an automated gate: it never fails a build.

How to report it: "P1: 14/15 verified, AUTH-9 not covered (needs a lockout account)". Coverage by count is not
quality: one shallow test tagged with five ids is still one test; review the tests behind each P1.
