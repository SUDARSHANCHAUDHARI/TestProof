#!/usr/bin/env node
/**
 * Flake history: remembers the result of every test run and ranks the flaky tests, worst first.
 *
 *   node scripts/flakes.mjs [files...] [--history reports/history.jsonl] [--keep 100] [--out reports/flakes.md]
 *
 * Without files it adds the last run (reports/junit.xml, reports/results.json). With files, each file is one run, oldest
 * first, e.g. the reports of the last CI runs. The same run is never added twice.
 *
 * A test is flaky when one of these is true:
 *   - it failed and then passed in the same run (retry or repeat)
 *   - it failed and passed on the same commit
 *   - it changed between pass and fail three times or more
 * A test that passed and now fails is broken, not flaky: it is listed on its own.
 *
 * Writes reports/flakes.md and reports/flakes.json. Exit code: 0 done (report only), 2 could not run.
 * No dependencies, no network.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categorize, defaultResultFiles, loadRuns } from './test-results.mjs';

const USAGE =
  'Usage: node scripts/flakes.mjs [result files...] [--history file] [--keep runs] [--out file.md]';
const MIN_CHANGES = 3;

export function parseOptions(args) {
  const options = { files: [], history: 'reports/history.jsonl', keep: 100, out: 'reports/flakes.md' };
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--')) {
      options.files.push(args[i]);
      continue;
    }
    if (!['history', 'keep', 'out'].includes(name)) throw new Error(`Unknown option: ${args[i]}`);
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error(`--${name} needs a value`);
    options[name] = name === 'keep' ? Number(value) : value;
  }
  if (!Number.isInteger(options.keep) || options.keep < 1)
    throw new Error('--keep needs a whole number above 0');
  if (!options.out.endsWith('.md')) throw new Error('--out needs a name that ends in .md');
  return options;
}

/** The commit that was tested, or null when that is not certain (uncommitted changes, no git). */
function currentCommit() {
  const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
  const changes = git('status', '--porcelain');
  if (changes.status !== 0 || changes.stdout.trim()) return null;
  const head = git('rev-parse', 'HEAD');
  return head.status === 0 ? head.stdout.trim() : null;
}

function startTime({ file, text, junit }) {
  const written = junit
    ? text.match(/<testsuites?\b[^>]*\btimestamp="([^"]+)"/)?.[1]
    : JSON.parse(text).stats?.startTime;
  const time = new Date(written ?? statSync(file).mtime);
  return (Number.isNaN(time.getTime()) ? statSync(file).mtime : time).toISOString();
}

/** One line of the history: { id, time, commit, tests: { [test]: 'pass' | 'fail' | 'flaky' }, causes }. */
export function toEntry(run, commit) {
  const seen = new Map();
  const causes = {};
  for (const { id, status, message } of run.results) {
    if (status === 'skipped') continue;
    seen.set(id, [...(seen.get(id) ?? []), status]);
    if (message) causes[id] = categorize(message)[1];
  }
  const outcome = (statuses) => {
    if (statuses.includes('flaky')) return 'flaky';
    if (!statuses.includes('failed')) return 'pass';
    return statuses.includes('passed') ? 'flaky' : 'fail';
  };
  return {
    id: createHash('sha256').update(run.text).digest('hex').slice(0, 16),
    time: startTime(run),
    commit,
    tests: Object.fromEntries([...seen].map(([id, statuses]) => [id, outcome(statuses)])),
    causes,
  };
}

/** Reads the history. A damaged line is left out and counted, so one bad write does not lose the rest. */
export function readHistory(text) {
  const entries = [];
  let damaged = 0;
  for (const line of text.split('\n').filter((item) => item.trim())) {
    try {
      const entry = JSON.parse(line);
      if (!entry.id || !entry.tests) throw new Error('not a run');
      entries.push(entry);
    } catch {
      damaged += 1;
    }
  }
  return { entries, damaged };
}

export function rank(entries) {
  const tests = new Map();
  for (const { time, commit, tests: outcomes, causes } of entries) {
    for (const [id, outcome] of Object.entries(outcomes)) {
      const runs = tests.get(id) ?? [];
      runs.push({ time, commit, outcome, cause: causes?.[id] });
      tests.set(id, runs);
    }
  }

  const flaky = [];
  const broken = [];
  for (const [id, runs] of tests) {
    const passedOn = new Set(
      runs.filter((run) => run.commit && run.outcome === 'pass').map((run) => run.commit),
    );
    const isProof = (run) => run.outcome === 'flaky' || (run.outcome === 'fail' && passedOn.has(run.commit));
    const changes = runs.filter((run, index) => index > 0 && run.outcome !== runs[index - 1].outcome).length;
    const isFlaky = runs.some(isProof) || changes >= MIN_CHANGES;
    const bad = runs.filter((run) => run.outcome !== 'pass');
    const cause = bad.findLast((run) => run.cause)?.cause ?? null;
    if (isFlaky) {
      flaky.push({
        id,
        bad: bad.length,
        runs: runs.length,
        rate: Math.round((bad.length / runs.length) * 100),
        cleanSince: runs.length - 1 - runs.findLastIndex((run) => run.outcome !== 'pass'),
        lastBad: bad.at(-1).time,
        recent: runs.slice(-10).map((run) => run.outcome),
        cause,
      });
    } else if (runs.at(-1).outcome === 'fail') {
      const lastPass = runs.findLastIndex((run) => run.outcome === 'pass');
      broken.push({ id, failures: runs.length - 1 - lastPass, since: runs[lastPass + 1].time, cause });
    }
  }
  flaky.sort((a, b) => b.bad - a.bad || b.rate - a.rate || a.id.localeCompare(b.id));
  broken.sort((a, b) => b.failures - a.failures || a.id.localeCompare(b.id));
  return { runs: entries.length, tests: tests.size, flaky, broken };
}

const SIGNS = { pass: '✓', fail: '✗', flaky: '~' };
const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function toMarkdown(report) {
  const lines = [
    '# Flake history',
    '',
    `Runs: ${report.runs} · Tests: ${report.tests} · Flaky: ${report.flaky.length} · Broken now: ${report.broken.length}`,
    '',
  ];
  if (report.flaky.length > 0) {
    lines.push(
      '## Flaky tests, worst first',
      '',
      '| # | Test | Bad runs | Last 10 runs | Clean runs since | Last cause |',
      '|---|---|---|---|---|---|',
      ...report.flaky.map((test, index) => {
        const recent = test.recent.map((outcome) => SIGNS[outcome]).join(' ');
        return `| ${index + 1} | ${cell(test.id)} | ${test.bad} of ${test.runs} (${test.rate}%) | ${recent} | ${test.cleanSince} | ${cell(test.cause ?? '-')} |`;
      }),
      '',
      '✓ passed · ✗ failed · ~ failed and passed in the same run. Newest run on the right.',
      '',
      'Start at the top: fix the race, do not add retries. See the causes with `npm run triage`.',
      '',
    );
  } else {
    lines.push(
      report.runs < 2 ? 'No flaky tests yet. The history needs more runs to compare.' : 'No flaky tests. ✅',
      '',
    );
  }
  if (report.broken.length > 0) {
    lines.push(
      '## Broken, not flaky',
      '',
      '| Test | Failed runs in a row | Since | Last cause |',
      '|---|---|---|---|',
      ...report.broken.map(
        (test) =>
          `| ${cell(test.id)} | ${test.failures} | ${test.since.slice(0, 10)} | ${cell(test.cause ?? '-')} |`,
      ),
      '',
    );
  }
  return lines.join('\n');
}

/** Writes to a second file first, so a stopped run never leaves half a history. */
function save(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.info(USAGE);
    return;
  }
  const options = parseOptions(args);
  const missing = options.files.filter((file) => !existsSync(file));
  if (missing.length > 0) throw new Error(`Result file not found: ${missing.join(', ')}`);
  const stored = existsSync(options.history) ? readFileSync(options.history, 'utf8') : '';
  const { entries, damaged } = readHistory(stored);
  if (damaged > 0) console.error(`Left out ${damaged} damaged line(s) of ${options.history}.`);

  const files = options.files.length > 0 ? options.files : defaultResultFiles();
  if (files.length === 0 && entries.length === 0)
    throw new Error('No test results in reports/ and no history yet. Run the tests first.');
  // Files from elsewhere may belong to any commit.
  const commit = options.files.length > 0 ? null : currentCommit();
  const known = new Set(entries.map((entry) => entry.id));
  let added = 0;
  for (const run of loadRuns(files)) {
    const entry = toEntry(run, commit);
    if (known.has(entry.id) || Object.keys(entry.tests).length === 0) continue;
    known.add(entry.id);
    entries.push(entry);
    added += 1;
  }
  entries.sort((a, b) => a.time.localeCompare(b.time));
  const kept = entries.slice(-options.keep);
  if (added > 0 || kept.length < entries.length)
    save(options.history, kept.map((entry) => `${JSON.stringify(entry)}\n`).join(''));

  const report = rank(kept);
  const markdown = toMarkdown(report);
  save(options.out, `${markdown}\n`);
  save(options.out.replace(/\.md$/, '.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.info(markdown);
  console.info(`Added ${added} run(s) to ${options.history}. Written to ${options.out}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exitCode = 2;
  }
}
