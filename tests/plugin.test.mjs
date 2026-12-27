import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT, SKILL, tempDir } from './helpers.mjs';

const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');
const field = (text, name) => text.match(new RegExp(`^${name}: (.+)$`, 'm'))?.[1];

const INSTALLED = ['skills/testproof/SKILL.md', 'skills/test-reviewer/SKILL.md', 'agents/testproof-reviewer.md'];

function install(...args) {
  const result = spawnSync('bash', [join(ROOT, 'install.sh'), ...args], { encoding: 'utf8' });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

test('every version field is the same', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(field(read('skills', 'testproof', 'SKILL.md'), 'version'), version);
  assert.equal(field(read('skills', 'test-reviewer', 'SKILL.md'), 'version'), version);
});

// With a version there, Claude Code keeps installed copies on the old files until the string changes.
test('the plugin manifests have no version', () => {
  assert.equal(JSON.parse(read('.claude-plugin', 'plugin.json')).version, undefined);
  assert.equal(JSON.parse(read('.claude-plugin', 'marketplace.json')).plugins[0].version, undefined);
});

test('skill and agent names match their files', () => {
  assert.equal(field(read('skills', 'testproof', 'SKILL.md'), 'name'), 'testproof');
  assert.equal(field(read('skills', 'test-reviewer', 'SKILL.md'), 'name'), 'test-reviewer');
  assert.equal(field(read('agents', 'testproof-reviewer.md'), 'name'), 'testproof-reviewer');
});

test('the reviewer skill and agent share one checklist', () => {
  const body = (text) => text.slice(text.indexOf('You are a principal QA'));
  assert.equal(body(read('skills', 'test-reviewer', 'SKILL.md')), body(read('agents', 'testproof-reviewer.md')));
});

test('every reference guide named in the docs exists, and none is unused', () => {
  const guides = readdirSync(join(SKILL, 'references'));
  const docs = [read('skills', 'testproof', 'SKILL.md'), ...guides.map((g) => read('skills', 'testproof', 'references', g))];
  const named = new Set(docs.flatMap((text) => [...text.matchAll(/references\/([\w-]+\.md)/g)].map((m) => m[1])));
  for (const name of named) assert.ok(guides.includes(name), `${name} is named but missing`);
  const main = docs[0];
  for (const guide of guides) assert.ok(main.includes(guide), `${guide} is never named in SKILL.md`);
});

test('every command is documented and points at files that exist', () => {
  const commands = readdirSync(join(ROOT, 'commands'));
  assert.ok(commands.length > 0);
  for (const file of commands) {
    const text = read('commands', file);
    const call = `/testproof:${file.replace('.md', '')}`;
    assert.ok(field(text, 'description'), `${file} has no description`);
    assert.ok(text.includes('$ARGUMENTS'), `${file} ignores what the user typed`);
    for (const doc of ['README.md', 'DOCUMENTATION.md']) assert.ok(read(doc).includes(`\`${call}\``), `${call} is not in ${doc}`);
    for (const [, path] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) {
      assert.ok(existsSync(join(ROOT, path)), `${file} points at ${path}`);
    }
  }
});

test('installer copies, links and uninstalls', () => {
  const project = tempDir('install');
  const target = (file) => join(project, '.claude', file);

  assert.equal(install('--project', project).code, 0);
  for (const file of INSTALLED) assert.ok(existsSync(target(file)), file);

  assert.equal(install('--project', project, '--link').code, 0);
  assert.ok(lstatSync(target('skills/testproof')).isSymbolicLink());

  assert.equal(install('--project', project, '--uninstall').code, 0);
  for (const file of INSTALLED) assert.ok(!existsSync(target(file)), file);
  assert.ok(existsSync(join(SKILL, 'SKILL.md')), 'uninstalling a link must keep the source');
});

test('installer never replaces a skill it does not own', () => {
  const project = tempDir('foreign');
  const foreign = join(project, '.claude', 'skills', 'test-reviewer');
  mkdirSync(foreign, { recursive: true });
  writeFileSync(join(foreign, 'SKILL.md'), 'my own reviewer');

  for (const flags of [[], ['--uninstall']]) {
    const result = install('--project', project, ...flags);
    assert.equal(result.code, 1);
    assert.match(result.out, /Not a TestProof file/);
  }
  assert.equal(readFileSync(join(foreign, 'SKILL.md'), 'utf8'), 'my own reviewer');
  assert.ok(!existsSync(join(project, '.claude', 'skills', 'testproof')));
});
