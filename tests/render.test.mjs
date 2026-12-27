import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { forEachParallel, render, ROOT, run, scaffold, scaffoldAsync, stage, tempDir } from './helpers.mjs';

const read = (dir, file) => readFileSync(join(dir, file), 'utf8');
const allFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

const product = (axes) =>
  Object.entries(axes).reduce((rows, [key, values]) => rows.flatMap((row) => values.map((value) => [...row, `--${key}`, value])), [[]]);

const COMBINATIONS = [
  ...product({ type: ['ui', 'ui-api'], auth: ['no'], db: ['none', 'postgres'], ci: ['github', 'gitlab', 'none'], browsers: ['chromium', 'cross'], visual: ['no', 'yes'], a11y: ['no', 'yes'] }),
  ...product({ type: ['ui', 'ui-api'], roles: ['user', 'user,admin'], session: ['setup', 'worker'], mfa: ['no', 'yes', 'user'], db: ['none', 'mysql'], ci: ['github', 'gitlab'], reporter: ['html', 'allure'] }),
  ...product({ type: ['api'], auth: ['yes', 'no'], db: ['none', 'postgres', 'mysql'], ci: ['github', 'gitlab', 'none'], reporter: ['html', 'allure'] }),
];

test('the template manifest matches the templates', () => {
  const { code, out } = run(join(ROOT, 'scripts', 'update-manifest.mjs'), ['--check']);
  assert.equal(code, 0, out);
});

test(`option combinations render cleanly (${COMBINATIONS.length})`, async () => {
  await forEachParallel(COMBINATIONS, async (flags) => {
    const dir = tempDir('render');
    const { code, out } = await scaffoldAsync(dir, flags);
    assert.equal(code, 0, `${flags.join(' ')}\n${out}`);
    JSON.parse(read(dir, 'package.json'));
    assert.equal(existsSync(join(dir, '.qa-scaffold')), false, 'staging folder removed');
    for (const file of allFiles(dir)) {
      const text = readFileSync(file, 'utf8');
      assert.doesNotMatch(text, /^\s*(\/\/|#|<!--)\s*@(if|elif|else|endif)\b/m, `${file} (${flags.join(' ')})`);
      assert.doesNotMatch(text, /\{\{[A-Z_]+\}\}/, `${file} (${flags.join(' ')})`);
    }
  });
});

test('options decide which files are written', () => {
  const full = tempDir('full');
  scaffold(full, ['--type', 'ui-api', '--roles', 'user,admin', '--mfa', 'admin', '--db', 'postgres', '--visual', 'yes', '--browsers', 'cross']);
  for (const file of ['src/auth/totp.ts', 'src/db/DbClient.ts', 'scripts/visual.sh', 'tests/a11y/key-pages.spec.ts', '.github/workflows/tests.yml', 'scripts/openapi-gen.mjs']) {
    assert.ok(existsSync(join(full, file)), file);
  }
  assert.match(read(full, '.env.example'), /TEST_ADMIN_TOTP_SECRET=/);
  assert.doesNotMatch(read(full, '.env.example'), /^TEST_TOTP_SECRET=/m);
  assert.match(read(full, 'playwright.config.ts'), /mobile-safari/);

  const small = tempDir('small');
  scaffold(small, ['--type', 'api', '--auth', 'no', '--ci', 'gitlab']);
  assert.ok(existsSync(join(small, '.gitlab-ci.yml')));
  for (const file of ['playwright.config.ts', '.github', 'src/db']) assert.equal(existsSync(join(small, file)), false, file);
});

test('a changed or missing template stops the build', () => {
  const dir = tempDir('changed');
  const flags = ['--type', 'api'];
  stage(dir, flags);
  appendFileSync(join(dir, '.qa-scaffold', 'shared', 'CLAUDE.md'), 'edited');
  const { code, out } = render('build', dir, flags);
  assert.equal(code, 1);
  assert.match(out, /differs\s+shared\/CLAUDE\.md/);
  assert.equal(existsSync(join(dir, 'package.json')), false);

  const empty = render('build', tempDir('missing'), flags);
  assert.equal(empty.code, 1);
  assert.match(empty.out, /missing\s+shared\/CLAUDE\.md/);
});

test('existing user files are kept', () => {
  const dir = tempDir('existing');
  writeFileSync(join(dir, 'README.md'), 'my readme\n');
  writeFileSync(join(dir, '.gitignore'), 'mine\n');
  assert.equal(scaffold(dir, ['--type', 'api']).code, 0);
  assert.equal(read(dir, 'README.md'), 'my readme\n');
  assert.ok(existsSync(join(dir, 'TESTING.md')));
  assert.match(read(dir, '.gitignore'), /^mine\n[\s\S]*node_modules/);

  const busy = tempDir('busy');
  writeFileSync(join(busy, 'package.json'), '{"name":"mine"}');
  const { code, out } = scaffold(busy, ['--type', 'api']);
  assert.equal(code, 1);
  assert.match(out, /already has files/);
  assert.equal(read(busy, 'package.json'), '{"name":"mine"}');
});

test('in a subfolder of a repository the CI file goes to the top folder', () => {
  const repo = tempDir('subfolder');
  mkdirSync(join(repo, '.git'));
  const dir = join(repo, 'e2e');
  mkdirSync(dir);
  assert.equal(scaffold(dir, ['--type', 'ui']).code, 0);
  assert.ok(existsSync(join(repo, '.github', 'workflows', 'e2e-tests.yml')));
  assert.equal(existsSync(join(dir, '.github')), false);
});

test('invalid options are rejected with exit code 2', () => {
  const invalid = [
    [], ['--type', 'desktop'], ['--type', 'api', '--visual', 'yes'], ['--type', 'ui', '--auth', 'no', '--mfa', 'yes'],
    ['--type', 'ui', '--mfa', 'ghost'], ['--type', 'ui', '--nope', 'x'],
  ];
  for (const flags of invalid) assert.equal(render('plan', tempDir('invalid'), flags).code, 2, flags.join(' '));
});

test('the build command that plan prints is accepted', () => {
  for (const flags of [['--type', 'api'], ['--type', 'ui', '--auth', 'no'], ['--type', 'ui-api', '--no-env']]) {
    const dir = tempDir('command');
    const plan = stage(dir, flags);
    const printed = plan.out.match(/render\.mjs build --dir \S+ (.*)/)[1].split(' ');
    const build = render('build', dir, printed);
    assert.equal(build.code, 0, build.out);
    assert.equal(existsSync(join(dir, '.env')), !flags.includes('--no-env'));
  }
});

test('each test file belongs to one project, whatever folder the project is in', () => {
  const dir = tempDir('folders');
  const { code, out } = scaffold(dir, ['--type', 'ui-api', '--mfa', 'yes', '--visual', 'yes', '--a11y', 'yes']);
  assert.equal(code, 0, out);
  const config = read(dir, 'playwright.config.ts');
  const helper = config.match(/const inTests = [\s\S]*?;\n/)[0].replace(': string', '');
  const calls = [...new Set(config.match(/\binTests\('[^)]*\)/g))];
  const patterns = new Function(`${helper} return [${calls.join(', ')}];`)();
  const files = {
    'ui/a.spec.ts': 'ui|e2e|a11y', 'e2e/a.spec.ts': 'ui|e2e|a11y', 'a11y/a.spec.ts': 'ui|e2e|a11y',
    'api/users/a.spec.ts': 'api', 'unit/a.spec.ts': 'unit', 'visual/a.spec.ts': 'visual', 'setup/a.setup.ts': 'setup',
  };
  for (const root of ['/work/shop', '/work/e2e', '/work/api', '/work/tests/e2e', '/work/tests/api', 'C:\\work\\tests\\ui'])
    for (const [file, folders] of Object.entries(files)) {
      const path = [root, 'tests', ...file.split('/')].join(root.includes('\\') ? '\\' : '/');
      const matches = calls.filter((_, index) => patterns[index].test(path));
      assert.equal(matches.length, 1, `${path}: ${matches.join(', ') || 'no project'}`);
      assert.ok(matches[0].startsWith(`inTests('${folders}'`), `${path}: ${matches[0]}`);
    }
});

test('API request contexts start without the browser session', () => {
  const dir = tempDir('session');
  const { code, out } = scaffold(dir, ['--type', 'ui-api']);
  assert.equal(code, 0, out);
  let contexts = 0;
  for (const file of allFiles(dir).filter((name) => name.endsWith('.ts')))
    for (const [, options] of readFileSync(file, 'utf8').matchAll(/request\.newContext\(([\s\S]*?)\);/g)) {
      contexts += 1;
      assert.match(options, /storageState: \{ cookies: \[\], origins: \[\] \}/, file);
    }
  assert.equal(contexts, 3);
});
