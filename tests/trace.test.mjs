import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { TEMPLATES, run, tempDir } from './helpers.mjs';

const TRACE = join(TEMPLATES, 'shared', 'scripts', 'trace-matrix.mjs');
const IDS = ['APP-1', 'APP-2', 'APP-3'];

/** Runs the matrix over one test file and returns the report line of each requirement. */
function trace(code, results) {
  const dir = tempDir('trace');
  mkdirSync(join(dir, 'docs'));
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'docs', 'requirements.csv'), ['id,title,priority', ...IDS.map((id) => `${id},Rule,P1`)].join('\n'));
  writeFileSync(join(dir, 'tests', 'a.test.ts'), code);
  const cases = results.map(([name, ok]) => `<testcase name="${name}">${ok ? '' : '<failure/>'}</testcase>`);
  writeFileSync(join(dir, 'junit.xml'), `<testsuite>${cases.join('')}</testsuite>`);
  const result = run(TRACE, ['--results', 'junit.xml'], { cwd: dir });
  assert.equal(result.code, 0, result.out);
  const lines = readFileSync(join(dir, 'reports', 'traceability.md'), 'utf8').split('\n');
  return Object.fromEntries(IDS.map((id) => [id, lines.find((line) => line.includes(id))]));
}

test('counts tests made with each, in every form', () => {
  const rows = trace(
    `describe('users', () => {
  it('reads @APP-1', async () => {});
  it.each([['a', (x) => x], ['b', null]])('rejects %s @APP-2', async (name, fn) => { await call('(', name); });
  test.each<Row>\`
    a | b
    \${1} | \${2}
  \`('adds $a @APP-3', ({ a }) => {});
});`,
    [
      ['users reads @APP-1', true],
      ['users rejects a @APP-2', true],
      ['users rejects b @APP-2', false],
      ['users adds 1 @APP-3', true],
    ],
  );
  assert.match(rows['APP-1'], /verified/i);
  assert.match(rows['APP-2'], /failing/i);
  assert.match(rows['APP-3'], /verified/i);
});

test('a tag inside describe.each belongs to that test only', () => {
  const rows = trace(
    `describe.each([1, 2])('size %i', (size) => {
  it('one @APP-1', () => {});
  it('two @APP-2', () => {});
});`,
    [['size 1 one @APP-1', true], ['size 1 two @APP-2', false]],
  );
  assert.match(rows['APP-1'], /verified/i);
  assert.match(rows['APP-2'], /failing/i);
  assert.match(rows['APP-3'], /not covered/i);
});

test('a passing known-bug test does not verify its requirement', () => {
  const rows = trace(
    `test('total is right', { tag: '@APP-1' }, async () => {});
test.describe('Known bugs', { tag: '@known-bug' }, () => {
  test('discount is ignored', { tag: '@APP-1' }, async () => {});
});
it('keeps the old name @known-bug @APP-2', async () => {});
test('sorts by price', { tag: ['@APP-3', '@known-bug'] }, async () => {});`,
    [
      ['total is right', true],
      ['Known bugs › discount is ignored', true],
      ['keeps the old name @known-bug @APP-2', true],
      ['sorts by price', false],
    ],
  );
  assert.match(rows['APP-1'], /\| known bug \|/);
  assert.match(rows['APP-2'], /\| known bug \|/);
  assert.match(rows['APP-3'], /failing/i);
});
