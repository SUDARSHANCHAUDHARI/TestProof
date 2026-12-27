---
description: Review test code, read-only, with concrete fixes and a scorecard.
argument-hint: "[files, folder or branch]"
---

Review the tests. The user may name the scope.

If no scope is given, use the changed test files, or the whole test project when nothing changed.

Give the scope to the `testproof-reviewer` agent. If agents are not available, use the `test-reviewer` skill.
The review never edits files. Show its full report: findings by severity with file, line and fix, and the scorecard.
