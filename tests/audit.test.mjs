import assert from 'node:assert/strict';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { ROOT, TEMPLATES, run, tempDir } from './helpers.mjs';

const AUDIT = join(TEMPLATES, 'shared', 'scripts', 'audit.mjs');

/** The structure checks use the TypeScript of the project, so the tests need one too. */
const typescript = process.env.TYPESCRIPT_DIR ?? join(ROOT, 'node_modules', 'typescript');
assert.ok(existsSync(typescript), 'TypeScript is missing. Run npm install, or set TYPESCRIPT_DIR.');

function audit(files, { runner = 'playwright', withTypescript = true, args = [] } = {}) {
  const dir = tempDir('audit');
  writeFileSync(join(dir, 'package.json'), '{}');
  writeFileSync(join(dir, `${runner}.config.ts`), '');
  if (withTypescript) {
    mkdirSync(join(dir, 'node_modules'));
    symlinkSync(typescript, join(dir, 'node_modules', 'typescript'));
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const result = run(AUDIT, ['--root', dir, '--json', ...args]);
  return { code: result.code, ...JSON.parse(result.out) };
}

const inTest = (body) => `test('case', async ({ page, api }) => {\n${body}\n});\n`;
const GOOD = "await expect(page.getByText('Total')).toHaveText('10');";

/** Audits every case as its own file in one run and compares the rules found. */
function compare(cases, options) {
  const files = Object.fromEntries(cases.map(([, code], index) => [`tests/case${index}.spec.ts`, code]));
  const { findings } = audit(files, options);
  for (const [index, [name, , expected]] of cases.entries()) {
    const rules = findings.filter((item) => item.file === `tests/case${index}.spec.ts`).map((item) => item.rule);
    assert.deepEqual(rules, expected, name);
  }
}

test('finds assertions that cannot fail', () => {
  const alone = (code) => inTest(`${GOOD}\n${code}`);
  compare([
    ['web-first without await', alone("expect(page.getByText('a')).toBeVisible();"), ['missing-await']],
    ['poll without await', alone('expect.poll(() => api.total()).toBe(3);'), ['missing-await']],
    ['resolves without await', alone('expect(api.load()).resolves.toBe(3);'), ['missing-await']],
    ['no matcher', alone('expect(await api.total());'), ['unfinished-assertion']],
    ['matcher not called', alone('expect(await api.total()).toBe;'), ['unfinished-assertion']],
    ['constant', alone('expect(true).toBe(true);'), ['constant-assertion']],
    ['same value', alone('const id = await api.id();\nexpect(id).toBe(id);'), ['constant-assertion']],
    ['locator is defined', alone("const row = page.getByRole('row');\nexpect(row).toBeDefined();"), ['always-true-assertion']],
    ['promise is truthy', alone("expect(page.getByText('a').isVisible()).toBeTruthy();"), ['always-true-assertion']],
    ['count from 0', alone('const rows = await api.rows();\nexpect(rows.length).toBeGreaterThanOrEqual(0);'), ['always-true-assertion']],
    ['dropped by try', alone('try {\n  expect(await api.total()).toBe(3);\n} catch {\n  // nothing\n}'), ['swallowed-assertion']],
    ['dropped by .catch', alone("await expect(page.getByText('a')).toBeVisible().catch(() => {});"), ['swallowed-assertion']],
  ]);
});

test('finds tests that may pass without a real check', () => {
  compare([
    ['none', inTest('await page.reload();'), ['test-without-assertion']],
    ['only in a comment', inTest('// expect(1).toBe(2)\nawait page.reload();'), ['test-without-assertion']],
    ['only in an if', inTest(`if (await api.ready()) {\n${GOOD}\n}`), ['conditional-assertion']],
    ['only in a loop over app data', inTest('for (const row of await api.rows()) {\nexpect(row.price).toBe(3);\n}'), ['conditional-assertion']],
    ['only exists', inTest('const user = await api.user();\nexpect(user).toBeDefined();\nexpect(user.name).not.toBeNull();'), ['weak-assertion']],
  ]);
});

test('leaves good tests alone', () => {
  compare([
    ['awaited', inTest(GOOD), []],
    ['together', inTest("await Promise.all([expect(page.getByText('a')).toBeVisible(), page.reload()]);"), []],
    ['helper in the same file', `async function look(page) {\n${GOOD}\n}\n${inTest('await look(page);')}`, []],
    ['helper of a page object', inTest('await page.expectLoaded();'), []],
    ['loop over imported data', `import { NAMES } from './names';\n${inTest('for (const name of NAMES) {\nawait expect(page.getByText(name)).toBeVisible();\n}')}`, []],
    ['unit test in a Playwright project', `import { screen } from '@testing-library/react';\n${inTest("expect(screen.getByText('a')).toBeVisible();")}`, []],
    ['loop over a fixed list', inTest("const names = ['a', 'b'];\nfor (const name of names) {\nawait expect(page.getByText(name)).toBeVisible();\n}"), []],
    ['if with a check on both sides', inTest(`if (await api.ready()) {\n${GOOD}\n} else {\nthrow new Error('not ready');\n}`), []],
    ['error passed on', inTest(`try {\n${GOOD}\n} catch (error) {\nthrow new Error('x', { cause: error });\n}`), []],
    ['fails on purpose', inTest(`${GOOD}\nif (await api.bad()) expect(true).toBe(false);`), []],
    ['yes/no value', inTest('expect(await api.isReady()).toBeTruthy();'), []],
    ['exists, then the value', inTest('const user = await api.user();\nexpect(user).toBeDefined();\nexpect(user.name).toBe("Ada");'), []],
    ['retried block', inTest('await expect(async () => {\nexpect(await api.total()).toBe(3);\n}).toPass();'), []],
    ['parameter with the name of a locator', `const row = page.getByRole('row');\n${inTest('const check = (row) => expect(row).toBeDefined();\ncheck(await api.row());\nexpect(await api.total()).toBe(1);')}`, []],
  ]);
});

test('jest: page matchers need no await', () => {
  const code = inTest("expect(screen.getByText('a')).toBeVisible();");
  assert.deepEqual(audit({ 'tests/a.test.ts': code }, { runner: 'jest' }).findings, []);
});

test('applies the line rules to code spread over several lines, once', () => {
  const { findings } = audit({
    'tests/a.spec.ts': inTest(
      `${GOOD}\nexpect(\n  await page\n    .getByRole('row')\n    .count(),\n).toBe(3);\nawait page\n  .click('#save');\nawait page.waitForTimeout(\n  500,\n);`,
    ),
  });
  assert.deepEqual(
    findings.map(({ rule, line }) => [rule, line]),
    [
      ['hard-wait', 10],
      ['non-retrying-assertion', 3],
      ['selector-string-action', 8],
    ],
  );
});

test('audit-ignore works only with a reason', () => {
  const wait = (comment) => inTest(`${GOOD}\nawait page.waitForTimeout(500);${comment}`);
  const withReason = audit({ 'tests/a.spec.ts': wait(' // audit-ignore: the clock of the device is slow') });
  assert.equal(withReason.code, 0);
  assert.deepEqual(withReason.findings, []);
  assert.deepEqual(withReason.ignored, [
    { file: 'tests/a.spec.ts', line: 3, rule: 'hard-wait', reason: 'the clock of the device is slow' },
  ]);

  const without = audit({ 'tests/a.spec.ts': wait(' // audit-ignore') });
  assert.equal(without.code, 1);
  assert.deepEqual(without.findings.map((item) => item.rule).sort(), ['hard-wait', 'ignore-without-reason']);

  const above = inTest(`${GOOD}\n// audit-ignore: old browser\nexpect(\n  page.getByText('a'),\n).toBeVisible();`);
  assert.deepEqual(audit({ 'tests/a.spec.ts': above }).findings, []);
});

test('without TypeScript the line rules still work and the report says what was skipped', () => {
  const files = { 'tests/a.spec.ts': inTest('await page.waitForTimeout(5);') };
  const result = audit(files, { withTypescript: false });
  assert.equal(result.structureChecked, false);
  assert.deepEqual(result.findings.map((item) => item.rule).sort(), ['hard-wait', 'test-without-assertion']);
});
