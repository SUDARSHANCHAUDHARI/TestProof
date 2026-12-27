import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { TEMPLATES, run, tempDir } from './helpers.mjs';

const SCRIPTS = join(TEMPLATES, 'shared', 'scripts');
const EVIDENCE = join(SCRIPTS, 'evidence.mjs');
const { flakeSection, gateSection, proofSection, requirementSection, toHtml, verdict, withAge } =
  await import(EVIDENCE);

const gates = (changes = {}) => ({
  mode: 'full',
  limited: false,
  passed: true,
  steps: [{ name: 'Tests', result: 'pass', seconds: 3 }],
  ...changes,
});
const good = gateSection(gates());

test('a gate counts as good only when all of it ran and passed', () => {
  assert.equal(good.state, 'good');
  assert.equal(gateSection(gates({ mode: 'static' })).state, 'attention');
  assert.equal(gateSection(gates({ limited: true })).state, 'attention');
  const open = [{ name: 'Markers', result: 'open', seconds: null }];
  assert.equal(gateSection(gates({ steps: open })).state, 'attention');
  const failed = [{ name: 'Lint', result: 'fail', seconds: 1 }];
  const section = gateSection(gates({ passed: false, steps: failed }));
  assert.equal(section.state, 'problem');
  assert.match(section.summary, /Lint/);
});

test('missed breaks, open requirements and recent flakes are never good', () => {
  const proof = (score, missed) =>
    proofSection({ summary: { score, caught: 1, missed, notJudged: 0 }, results: [] }).state;
  assert.equal(proof(100, 0), 'good');
  assert.equal(proof(50, 1), 'attention');
  assert.equal(proof(null, 0), 'missing');
  for (const gap of ['leftOut', 'excluded', 'notRun', 'unstable']) {
    const summary = { score: 100, caught: 1, missed: 0, notJudged: 0 };
    const partial = proofSection({ summary, results: [], [gap]: ['x'] });
    assert.equal(partial.state, 'attention', gap);
    assert.match(partial.summary, /Only a part: 1 (break|test) not/);
  }

  const requirement = (priority, status) =>
    requirementSection({ requirements: [{ id: 'A-1', title: 'x', priority, status, tests: [] }] }).state;
  assert.equal(requirement('P1', 'verified'), 'good');
  assert.equal(requirement('P1', 'NOT COVERED'), 'problem');
  assert.equal(requirement('P2', 'NOT COVERED'), 'attention');
  assert.equal(requirement('P2', 'FAILING'), 'problem');
  assert.equal(requirement('P1', 'covered'), 'attention');
  assert.equal(requirement('P1', 'known bug'), 'attention');

  const flakes = (cleanSince) =>
    flakeSection({ runs: 20, broken: [], flaky: [{ id: 'a', bad: 1, runs: 20, cleanSince, cause: null }] }).state;
  assert.equal(flakes(2), 'attention');
  assert.equal(flakes(10), 'good');
});

test('the verdict needs fresh evidence everywhere', () => {
  assert.equal(verdict([good]).headline, 'Proven');
  assert.equal(verdict([withAge(good, 2, 1)]).headline, 'Proven');
  assert.equal(verdict([withAge(good, 1, 2)]).headline, 'Not fully proven');
  assert.equal(verdict([good, { ...good, state: 'missing' }]).headline, 'Not fully proven');
  assert.equal(verdict([{ ...good, state: 'missing' }, { ...good, state: 'problem' }]).headline, 'Not ready');
});

test('the page has no scripts and shows names as text', () => {
  const name = '<script>alert("x")</script>';
  const section = { ...good, summary: name, columns: [name], rows: [[name]] };
  const html = toHtml({ project: name, version: name, createdAt: 0, sections: [section] });
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)/);
  assert.doesNotMatch(html, /https?:\/\//, 'loads nothing from elsewhere');
});

function project() {
  const cwd = tempDir('evidence');
  for (const folder of ['reports', 'tests', 'docs']) mkdirSync(join(cwd, folder));
  writeFileSync(join(cwd, 'package.json'), '{"name":"shop"}');
  writeFileSync(join(cwd, 'docs', 'requirements.csv'), 'id,title,priority,source\nSHOP-1,Pay by card,P1,\n');
  writeFileSync(
    join(cwd, 'tests', 'pay.spec.ts'),
    "import { test, expect } from '@playwright/test';\ntest('pays @SHOP-1', async ({ page }) => {\n  await expect(page.getByRole('status')).toHaveText('Paid');\n});\n",
  );
  return cwd;
}

test('reads a whole project, and says what is missing', () => {
  const cwd = project();
  const empty = run(EVIDENCE, [], { cwd });
  assert.equal(empty.code, 0, empty.out);
  assert.match(empty.out, /Not fully proven/);
  assert.match(empty.out, /Quality gate +No evidence/);

  const failure = '<failure message="Error: expect(received) secret-value">x</failure>';
  const report = (body) =>
    `<testsuites><testsuite><testcase name="pays @SHOP-1" classname="pay.spec.ts" time="1">${body}</testcase></testsuite></testsuites>`;
  writeFileSync(join(cwd, 'reports', 'junit.xml'), report(''));
  writeFileSync(join(cwd, 'reports', 'gates.json'), JSON.stringify(gates()));
  writeFileSync(join(cwd, 'reports', 'prove.json'), '{ half');
  const passing = run(EVIDENCE, [], { cwd });
  assert.match(passing.out, /Quality gate +Good/);
  assert.match(passing.out, /Last test run +Good +1 of 1 test passed/);
  assert.match(passing.out, /Requirements +Good/);
  assert.match(passing.out, /Proof run +No evidence +reports\/prove\.json could not be read/);

  const later = new Date(Date.now() + 60_000);
  utimesSync(join(cwd, 'tests', 'pay.spec.ts'), later, later);
  assert.match(run(EVIDENCE, [], { cwd }).out, /Quality gate +Look at this/, 'older than the code');

  writeFileSync(join(cwd, 'reports', 'junit.xml'), report(failure));
  const failing = run(EVIDENCE, [], { cwd });
  assert.match(failing.out, /Not ready\. Problems in: Last test run, Requirements\./);
  const html = readFileSync(join(cwd, 'reports', 'evidence.html'), 'utf8');
  assert.match(html, /Assertion mismatch/);
  assert.doesNotMatch(html, /secret-value/, 'error messages stay out of the page');
});

test('refuses to run in the wrong place or with unknown options', () => {
  assert.equal(run(EVIDENCE, [], { cwd: tempDir('evidence') }).code, 2);
  assert.equal(run(EVIDENCE, ['--out', 'page.txt'], { cwd: project() }).code, 2);
});

test('verify.sh saves a result that the report can read', () => {
  const cwd = project();
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  mkdirSync(join(cwd, 'node_modules'));
  writeFileSync(join(cwd, 'playwright.config.ts'), '');
  // A stand-in for npx: everything passes, except ESLint when LINT=bad.
  writeFileSync(join(bin, 'npx'), '#!/bin/sh\n[ "$1" = eslint ] && [ "$LINT" = bad ] && exit 1\nexit 0\n', {
    mode: 0o755,
  });
  const verify = (args, lint) => {
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, LINT: lint };
    const { status } = spawnSync('bash', [join(SCRIPTS, 'verify.sh'), ...args], { cwd, env });
    return { status, saved: JSON.parse(readFileSync(join(cwd, 'reports', 'gates.json'), 'utf8')) };
  };
  const passed = verify([], 'good');
  assert.equal(passed.status, 0);
  assert.equal(gateSection(passed.saved).state, 'good');
  assert.equal(passed.saved.steps.length, 8);

  const failed = verify(['--quick', '--grep', 'say "hi"'], 'bad');
  assert.equal(failed.status, 1);
  assert.equal(failed.saved.limited, true);
  assert.match(gateSection(failed.saved).summary, /^Failed: Lint \(eslint\)\.$/);
});
