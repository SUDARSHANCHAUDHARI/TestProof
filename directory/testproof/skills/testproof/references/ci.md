# CI/CD

Write the pipeline for the user's provider (`.github/workflows/tests.yml` or `.gitlab-ci.yml`). Show it to the user
before it is committed, and never edit an existing pipeline without asking.

**Project in a subfolder** (e.g. `e2e/`): CI only reads the top folder of the repository, so the file goes there, with
the subfolder as its working directory.

## Pipeline shape (both providers)

```
quality  (exact locked versions, then the static check)              fast feedback, no browsers
   |
test     (Playwright: 2 shards, 1 with 2FA, blob + junit per shard | Jest: one job, junit + html)
   |
report   (Playwright: merge blobs into one HTML report; always runs, even after failures)
```

## Principles

- **Fail fast**: static checks first; tests only run when the code is lint and type clean.
- **Same versions every time**: use exactly the versions in the lock file; key the cache on that file.
- **Node version** from `.nvmrc`.
- **Browsers**: provide only the browsers you test on, or use the official Playwright image that matches the project's
  Playwright version.
- **Sharding**: split the run into shards, use the `blob` reporter, then merge. Scale with suite duration (aim < 10 min per shard).
- **Artifacts always** (`if: !cancelled()` / `when: always`): reports, traces, junit: failures are where you need them.
- **Reachable address**: a CI machine cannot reach an app that runs only on a developer's computer. Point the CI
  settings at a deployed test environment.
- **Secrets** as masked CI secrets; addresses as CI variables. Never echo them.
- **Concurrency**: cancel superseded runs on the same branch (GitHub `concurrency`, GitLab `interruptible`).
- **Triggers**: PRs/MRs + main branch + manual; nightly `@regression` via schedule.
- `forbidOnly` in CI so a stray `.only` fails the build; retries only in CI (2), and flaky tests get tickets.

## Values to configure

| Value | Type | When |
|---|---|---|
| App address, test-id attribute | variable | UI |
| API base address | variable | API |
| Test account name and password, per role | masked secret | login |
| TOTP secret, per role that uses 2FA | masked secret | 2FA |
| Database connection string (read-only user) | masked secret | DB checks |

GitHub: Settings -> Secrets and variables -> Actions.
GitLab: Settings -> CI/CD -> Variables (mark secrets Masked; Protected if only for protected branches).

## Useful extras

- Run only the tests changed since the main branch on PRs (fast pre-check job).
- Smoke job on deploy: only the tests tagged `@smoke`.
- 2FA projects run in one CI job, or with one account per job.
