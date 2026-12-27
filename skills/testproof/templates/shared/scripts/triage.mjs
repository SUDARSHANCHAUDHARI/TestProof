#!/usr/bin/env node
/**
 * Failure triage: groups failed tests by likely root cause and finds flaky tests, so a red CI run
 * becomes a short list of problems instead of a wall of stack traces.
 *
 *   node scripts/triage.mjs [files...] [--out reports/triage.md] [--summary]
 *
 * Inputs (default: reports/junit.xml and reports/results.json if present):
 *   - JUnit XML from Playwright or jest-junit
 *   - Playwright JSON report (knows about retries, so it detects tests that passed only on retry)
 * Several files = several runs: a test that fails in some runs and passes in others is flaky.
 * --summary prints the Markdown only (for $GITHUB_STEP_SUMMARY). Exit code: 0 (report only).
 * No dependencies, no network.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { categorize, defaultResultFiles, loadRuns } from './test-results.mjs';

const args = process.argv.slice(2);
let out = 'reports/triage.md';
let summaryOnly = false;
const inputs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = args[++i];
  else if (args[i] === '--summary') summaryOnly = true;
  else if (args[i] === '--help') {
    console.info('Usage: node scripts/triage.mjs [junit.xml|results.json ...] [--out file] [--summary]');
    process.exit(0);
  } else inputs.push(args[i]);
}
const missing = inputs.filter((file) => !existsSync(file));
if (missing.length > 0) console.error(`Skipping missing result file(s): ${missing.join(', ')}`);
inputs.splice(0, inputs.length, ...inputs.filter((file) => existsSync(file)));
if (inputs.length === 0 && missing.length === 0) inputs.push(...defaultResultFiles());
if (inputs.length === 0) {
  console.error(
    'No test results in reports/. Run `npm test` first, or pass JUnit XML / Playwright JSON files.',
  );
  process.exit(2);
}

const runs = loadRuns(inputs);

// One entry per test across all runs.
const tests = new Map();
for (const run of runs) {
  for (const result of run.results) {
    const entry = tests.get(result.id) ?? { ...result, statuses: [] };
    entry.statuses.push(result.status);
    if (result.message) entry.message = result.message;
    entry.seconds = Math.max(entry.seconds, result.seconds);
    tests.set(result.id, entry);
  }
}
const all = [...tests.values()];
const flaky = all.filter(
  (t) => t.statuses.includes('flaky') || (t.statuses.includes('failed') && t.statuses.includes('passed')),
);
const failed = all.filter((t) => !flaky.includes(t) && t.statuses.includes('failed'));

/** Same root cause = same category and the same first error line once numbers, ids and quotes are normalised. */
const signature = (message) =>
  (message.split('\n').find((line) => line.trim()) ?? '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '<id>')
    .replace(/\d+(\.\d+)?/g, 'N')
    .replace(/(["'`]).*?\1/g, '"…"')
    .trim()
    .slice(0, 160);

const groups = new Map();
for (const test of failed) {
  const [key, label, , advice] = categorize(test.message);
  const groupKey = `${key}|${signature(test.message)}`;
  const group = groups.get(groupKey) ?? { label, advice, example: test.message, tests: [] };
  group.tests.push(test);
  groups.set(groupKey, group);
}
const ordered = [...groups.values()].sort((a, b) => b.tests.length - a.tests.length);

const cell = (text) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const lines = [
  '# Test failure triage',
  '',
  `Runs: ${runs.length} (${runs.map((run) => relative(process.cwd(), run.file) || run.file).join(', ')}) · Tests: ${all.length} · Failed: ${failed.length} · Flaky: ${flaky.length}`,
  '',
];
if (failed.length === 0 && flaky.length === 0) lines.push('No failures and no flaky tests. ✅');
if (ordered.length > 0) {
  lines.push(`## Failures by root cause (${ordered.length} group${ordered.length === 1 ? '' : 's'})`, '');
  ordered.forEach((group, index) => {
    lines.push(
      `### ${index + 1}. ${group.label}: ${group.tests.length} test${group.tests.length === 1 ? '' : 's'}`,
      '',
    );
    lines.push(`**Next step:** ${group.advice}`, '');
    lines.push('```', group.example.split('\n').slice(0, 6).join('\n').slice(0, 900), '```', '');
    group.tests.slice(0, 10).forEach((test) => lines.push(`- ${test.id}`));
    if (group.tests.length > 10) lines.push(`- … and ${group.tests.length - 10} more`);
    lines.push('');
  });
}
if (flaky.length > 0) {
  lines.push(
    '## Flaky (failed, then passed on retry or in another run)',
    '',
    '| Test | Results | First error |',
    '|---|---|---|',
  );
  flaky.forEach((test) =>
    lines.push(
      `| ${cell(test.id)} | ${test.statuses.join(', ')} | ${cell(test.message.split('\n')[0] ?? '').slice(0, 140)} |`,
    ),
  );
  lines.push(
    '',
    'Flaky tests are bugs: find the race in the trace (shared data, missing wait for state), do not add retries.',
    '',
  );
}
const slowest = all
  .filter((test) => test.seconds > 0)
  .sort((a, b) => b.seconds - a.seconds)
  .slice(0, 5);
if (slowest.length > 0) {
  lines.push('## Slowest tests', '', '| Test | Seconds |', '|---|---|');
  slowest.forEach((test) => lines.push(`| ${cell(test.id)} | ${test.seconds.toFixed(1)} |`));
  lines.push('');
}

const markdown = lines.join('\n');
if (summaryOnly) {
  console.info(markdown);
} else {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, `${markdown}\n`);
  console.info(markdown);
  console.info(`\nWritten to ${out}`);
}
