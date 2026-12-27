// The edition in directory/testproof/ is submitted to the plugin directory, which refuses program files.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.mjs';

const EDITION = join(ROOT, 'directory', 'testproof');
const TEXT = ['.md', '.txt', '.json', '.yml', '.yaml'];
const IMAGES = ['.png', '.jpg', '.jpeg', '.webp'];

const entries = readdirSync(EDITION, { recursive: true, withFileTypes: true });
const files = entries.filter((e) => !e.isDirectory()).map((e) => join(e.parentPath, e.name));
const name = (file) => relative(EDITION, file);
const read = (...parts) => readFileSync(join(EDITION, ...parts), 'utf8');

test('the directory edition holds only allowed files, under 500 KiB without images', () => {
  assert.ok(entries.every((e) => e.isFile() || e.isDirectory()), 'no links');
  for (const file of files) {
    const allowed = [...TEXT, ...IMAGES].includes(extname(file)) || name(file) === 'LICENSE';
    assert.ok(allowed, `${name(file)} is not an allowed file type`);
    assert.ok(!/(^|\/)(CLAUDE\.md|AGENTS\.md|package\.json)$/.test(name(file)), name(file));
  }
  const size = files.filter((f) => !IMAGES.includes(extname(f))).reduce((sum, f) => sum + statSync(f).size, 0);
  assert.ok(size < 500 * 1024, `${size} bytes`);
});

test('every link and plugin path in the directory edition resolves inside it', () => {
  for (const file of files.filter((f) => extname(f) === '.md')) {
    const text = readFileSync(file, 'utf8');
    const links = [...text.matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)].map((m) => join(dirname(file), m[1]));
    const paths = [...text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)].map((m) => join(EDITION, m[1]));
    for (const target of [...links, ...paths]) {
      assert.ok(!name(target).startsWith('..') && existsSync(target), `${name(file)} points at ${name(target)}`);
    }
  }
});

test('the directory edition keeps the version, no manifest version, and one review checklist', () => {
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const skill of ['testproof', 'test-reviewer']) {
    assert.match(read('skills', skill, 'SKILL.md'), new RegExp(`^version: ${version.replaceAll('.', '\\.')}$`, 'm'));
  }
  assert.equal(JSON.parse(read('.claude-plugin', 'plugin.json')).version, undefined);
  const body = (text) => text.slice(text.indexOf('You are a principal QA'));
  assert.equal(body(read('skills', 'test-reviewer', 'SKILL.md')), body(read('agents', 'testproof-reviewer.md')));
});

test('the directory edition holds no commands, variables or settings file names the directory refuses', () => {
  const refused = [
    /\b(npm|npx|pnpm|yarn|pip|brew)\b/i,
    /\binstall/i,
    /```(bash|sh)\b/,
    /\bgit (diff|log|status|show|commit|checkout|reset|stash)\b/,
    /(^|[\s`(])--[a-z]/m,
    /\$(\{|[A-Za-z_])/,
    /\.env\b(?!\.)|\.auth\b|\.mcp\.json|CLAUDE\.md|AGENTS\.md|credential/i,
    /\b(hooks?|sub-?agents?)\b/i,
    /@[a-z-]+\/[a-z*-]+/i,
    /\bdownload/i,
    /\bregistr(y|ies)\b/i,
    /\badd(s|ing)?\b[^.\n]{0,40}\b(packages?|dependenc(y|ies))\b/i,
    /\b(husky|lint-staged)\b|&&\s*[a-z:]+\s*&&/,
    /&#?\w+;/,
    /\bwindow\.\w/,
  ];
  for (const file of files.filter((f) => ['.md', '.json'].includes(extname(f)))) {
    const text = readFileSync(file, 'utf8').replace(/\benv\.[A-Z_]+/g, '');
    for (const pattern of refused) assert.doesNotMatch(text, pattern, name(file));
  }
});
