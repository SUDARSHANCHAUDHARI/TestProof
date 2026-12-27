#!/usr/bin/env node
/**
 * Rewrites the template hashes in skills/testproof/scripts/render.mjs. Run it after changing a template.
 *   node scripts/update-manifest.mjs           update the MANIFEST block
 *   node scripts/update-manifest.mjs --check   exit 1 when the block is out of date
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const skill = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'testproof');
const templates = join(skill, 'templates');
const renderer = join(skill, 'scripts', 'render.mjs');
const LAYERS = [
  'shared', 'playwright/core', 'playwright/ui', 'playwright/auth', 'playwright/api', 'playwright/e2e',
  'playwright/visual', 'playwright/a11y', 'jest/core', 'api-common', 'db', 'ci/github', 'ci/gitlab',
];

// Must match normalise() and hash() in render.mjs.
const normalise = (text) => text.replace(/\r\n/g, '\n').replace(/\s+$/, '');
const hash = (text) => createHash('sha256').update(normalise(text)).digest('hex').slice(0, 8);

const filesIn = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split('\\').join('/'))
    .sort((a, b) => (a < b ? -1 : 1));

const listed = new Set(LAYERS.flatMap((layer) => filesIn(join(templates, layer)).map((file) => `${layer}/${file}`)));
const orphans = filesIn(templates).filter((file) => !listed.has(file));
if (orphans.length > 0) {
  console.error(`Templates outside every layer: ${orphans.join(', ')}`);
  process.exit(1);
}

const lines = LAYERS.map((layer) => {
  const entries = filesIn(join(templates, layer)).map((file) => `${file}:${hash(readFileSync(join(templates, layer, file), 'utf8'))}`);
  return `  '${layer}': '${entries.join(' ')}',`;
});
const source = readFileSync(renderer, 'utf8');
const block = /(\/\/ MANIFEST:BEGIN[^\n]*\nconst MANIFEST = \{\n)[\s\S]*?(\n\};\n\/\/ MANIFEST:END)/;
if (!block.test(source)) {
  console.error('MANIFEST block not found in render.mjs');
  process.exit(1);
}
const updated = source.replace(block, (_, start, end) => `${start}${lines.join('\n')}${end}`);

if (process.argv.includes('--check')) {
  if (updated !== source) {
    console.error('The template manifest is out of date. Run: npm run manifest');
    process.exit(1);
  }
  console.info(`Manifest is up to date (${listed.size} templates).`);
} else {
  writeFileSync(renderer, updated);
  console.info(updated === source ? 'Manifest already up to date.' : `Manifest updated (${listed.size} templates).`);
}
