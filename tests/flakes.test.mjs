import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { TEMPLATES, run, tempDir } from './helpers.mjs';

const SCRIPTS = join(TEMPLATES, 'shared', 'scripts');
const FLAKES = join(SCRIPTS, 'flakes.mjs');
const TRIAGE = join(SCRIPTS, 'triage.mjs');
const { parseOptions, rank } = await import(FLAKES);

const ERROR = 'Error: expect(received).toBe(expected)';

/** A Playwright JSON report. `outcomes` maps a test title to 'expected', 'unexpected', 'flaky' or 'skipped'. */
function playwrightReport(minute, outcomes) {
  const attempts = {
    expected: ['passed'],
    unexpected: ['failed'],
    flaky: ['failed', 'passed'],
    skipped: ['skipped'],
  };
  const specs = Object.entries(outcomes).map(([title, status]) => {
    const results = attempts[status].map((result) => ({
      status: result,
      duration: 100,
      errors: result === 'failed' ? [{ message: ERROR }] : [],
    }));
    return { title, file: 'cart.spec.ts', tests: [{ projectName: 'ui', status, results }] };
  });
  const startTime = new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString();
  return JSON.stringify({ stats: { startTime }, suites: [{ title: 'cart.spec.ts', specs }] });
}

const junitReport = (minute, failed) =>
  `<testsuites><testsuite name="cart" timestamp="2026-01-01T10:0${minute}:00">` +
  `<testcase name="adds" classname="cart.spec.ts" time="0.1">${failed ? `<failure message="${ERROR}">x</failure>` : ''}</testcase>` +
  '</testsuite></testsuites>';

const history = (...outcomes) =>
  outcomes.map((item, index) => {
    const [outcome, commit = null] = [item].flat();
    return { id: String(index), time: `2026-01-0${index + 1}`, commit, tests: { adds: outcome } };
  });
const groupOf = (...outcomes) => {
  const { flaky, broken } = rank(history(...outcomes));
  if (flaky.length > 0) return 'flaky';
  return broken.length > 0 ? 'broken' : 'fine';
};

test('tells flaky tests from broken and repaired ones', () => {
  assert.equal(groupOf('pass', 'flaky', 'pass'), 'flaky', 'passed on retry');
  assert.equal(groupOf(['fail', 'a'], ['pass', 'a']), 'flaky', 'same commit');
  assert.equal(groupOf(['fail', 'a'], ['pass', 'b']), 'fine', 'repaired by a commit');
  assert.equal(groupOf('fail', 'pass'), 'fine', 'commit not known');
  assert.equal(groupOf('pass', 'fail', 'pass'), 'fine', 'broke once, repaired once');
  assert.equal(groupOf('pass', 'fail', 'pass', 'fail'), 'flaky', 'keeps changing');
  assert.equal(groupOf('pass', 'fail', 'fail'), 'broken', 'fails since a change');
  assert.equal(groupOf('fail', 'fail'), 'broken', 'never passed');
});

test('ranks by bad runs and counts the clean runs since the last one', () => {
  const runs = ['flaky', 'flaky', 'pass', 'pass'].map((often, index) => ({
    id: String(index),
    time: `2026-01-0${index + 1}`,
    commit: null,
    tests: { often, ...(index === 3 ? { rarely: 'flaky' } : {}) },
  }));
  const { flaky } = rank(runs);
  assert.deepEqual(
    flaky.map(({ id, bad, runs: total, rate, cleanSince }) => [id, bad, total, rate, cleanSince]),
    [
      ['often', 2, 4, 50, 2],
      ['rarely', 1, 1, 100, 0],
    ],
  );
});

test('builds the history run by run, never counts a run twice, and keeps the newest', () => {
  const cwd = tempDir('flakes');
  mkdirSync(join(cwd, 'reports'));
  const addRun = (minute, outcomes, args = []) => {
    writeFileSync(join(cwd, 'reports', 'results.json'), playwrightReport(minute, outcomes));
    return run(FLAKES, args, { cwd });
  };
  const report = () => JSON.parse(readFileSync(join(cwd, 'reports', 'flakes.json'), 'utf8'));

  assert.match(addRun(1, { adds: 'expected', old: 'skipped' }).out, /needs more runs to compare/);
  addRun(2, { adds: 'flaky', old: 'skipped' });
  assert.match(addRun(2, { adds: 'flaky', old: 'skipped' }).out, /Added 0 run\(s\)/);
  assert.equal(report().runs, 2);
  assert.equal(report().tests, 1, 'skipped tests are not counted');
  assert.equal(report().flaky[0].id, 'cart.spec.ts › [ui] adds');
  assert.equal(report().flaky[0].cause, 'Assertion mismatch');

  appendFileSync(join(cwd, 'reports', 'history.jsonl'), '{"half a line\n');
  const afterDamage = addRun(3, { adds: 'expected' });
  assert.equal(afterDamage.code, 0);
  assert.match(afterDamage.out, /Left out 1 damaged line/);
  assert.equal(report().runs, 3);

  addRun(4, { adds: 'expected' }, ['--keep', '2']);
  assert.equal(report().runs, 2);
  assert.equal(report().flaky.length, 0, 'the flaky run is too old now');
});

test('counts JUnit and JSON of one run once, and each named file as its own run', () => {
  const cwd = tempDir('flakes');
  mkdirSync(join(cwd, 'reports'));
  writeFileSync(join(cwd, 'reports', 'results.json'), playwrightReport(1, { adds: 'expected' }));
  writeFileSync(join(cwd, 'reports', 'junit.xml'), junitReport(1, false));
  assert.match(run(FLAKES, [], { cwd }).out, /Runs: 1 /);

  const files = [true, false, true, false].map((failed, index) => {
    const name = `run${index}.xml`;
    writeFileSync(join(cwd, name), junitReport(index, failed));
    return name;
  });
  const { out } = run(FLAKES, [...files, '--history', 'ci.jsonl'], { cwd });
  assert.match(out, /Runs: 4 · Tests: 1 · Flaky: 1/);
  assert.match(out, /2 of 4 \(50%\) \| ✗ ✓ ✗ ✓ \| 1 \|/);
});

test('uses the commit only when nothing is uncommitted', () => {
  const cwd = tempDir('flakes');
  const commit = 'a'.repeat(40);
  mkdirSync(join(cwd, 'reports'));
  mkdirSync(join(cwd, 'bin'));
  // A stand-in for git, so the test makes no commit and does not depend on the git settings of this computer.
  const standIn = `#!/bin/sh\nif [ "$1" = status ]; then printf '%s' "$CHANGES"; else echo ${commit}; fi\n`;
  writeFileSync(join(cwd, 'bin', 'git'), standIn, { mode: 0o755 });
  const lastCommit = (minute, changes) => {
    writeFileSync(join(cwd, 'reports', 'results.json'), playwrightReport(minute, { adds: 'expected' }));
    const env = { ...process.env, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`, CHANGES: changes };
    assert.equal(run(FLAKES, [], { cwd, env }).code, 0);
    const lines = readFileSync(join(cwd, 'reports', 'history.jsonl'), 'utf8').trim().split('\n');
    return JSON.parse(lines.at(-1)).commit;
  };
  assert.equal(lastCommit(1, ''), commit);
  assert.equal(lastCommit(2, '?? changed.ts'), null);
});

test('refuses options and files it cannot use', () => {
  for (const args of [['--nope'], ['--keep', '0'], ['--keep', 'x'], ['--history'], ['--out', 'a.txt']])
    assert.throws(() => parseOptions(args), undefined, args.join(' '));
  const cwd = tempDir('flakes');
  assert.equal(run(FLAKES, [], { cwd }).code, 2);
  assert.equal(run(FLAKES, ['missing.xml'], { cwd }).code, 2);
});

test('triage still groups failures and finds flaky tests', () => {
  const cwd = tempDir('triage');
  mkdirSync(join(cwd, 'reports'));
  const outcomes = { adds: 'unexpected', removes: 'unexpected', pays: 'flaky', opens: 'expected' };
  writeFileSync(join(cwd, 'reports', 'results.json'), playwrightReport(1, outcomes));
  const { code, out } = run(TRIAGE, [], { cwd });
  assert.equal(code, 0);
  assert.match(out, /Tests: 4 · Failed: 2 · Flaky: 1/);
  assert.match(out, /1 group\)[\s\S]*Assertion mismatch: 2 tests/);
});
