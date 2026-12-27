#!/usr/bin/env node
/**
 * Evidence report: one HTML page that shows what is proven about this project, and what is not.
 *
 *   node scripts/evidence.mjs [--out reports/evidence.html]
 *
 * Reads what the other tools wrote to reports/: quality gate (verify.sh), last test run, proof run (prove.mjs) and
 * flake history (flakes.mjs). Runs the code audit and the requirements matrix itself, they take a moment.
 * Evidence that is missing, or older than the code, is shown as such and never counts as good.
 *
 * The page works offline and has no scripts. It shows test names and causes, not error messages, because those may
 * hold data from the app. Exit code: 0 written (report only), 2 could not run. No dependencies, no network.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toEntry } from './flakes.mjs';
import { defaultResultFiles, loadRuns } from './test-results.mjs';

const USAGE = 'Usage: node scripts/evidence.mjs [--out reports/evidence.html]';
const HERE = dirname(fileURLToPath(import.meta.url));
const MAX_ROWS = 50;
const RECENT_RUNS = 10;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A section: state is 'good', 'problem', 'attention' or 'missing'. */
const missing = (title, summary, command) => ({
  title,
  state: 'missing',
  summary,
  command,
  columns: [],
  rows: [],
});

export function gateSection(gates) {
  const failed = gates.steps.filter((step) => step.result === 'fail');
  const open = gates.steps.filter((step) => step.result === 'open');
  const partial = gates.mode !== 'full' || gates.limited;
  let state = 'good';
  let summary = `All ${gates.steps.length} steps passed.`;
  if (failed.length > 0 || !gates.passed) {
    state = 'problem';
    summary = `Failed: ${failed.map((step) => step.name).join(', ') || 'see the steps'}.`;
  } else if (partial) {
    state = 'attention';
    summary = `Passed, but only a part was run (${gates.limited ? 'selected tests' : `mode: ${gates.mode}`}).`;
  } else if (open.length > 0) {
    state = 'attention';
    summary = `Passed, with open points: ${open.map((step) => step.name).join(', ')}.`;
  }
  const words = { pass: 'Passed', fail: 'Failed', open: 'Open' };
  return {
    title: 'Quality gate',
    state,
    summary,
    command: 'npm run verify',
    columns: ['Step', 'Result', 'Seconds'],
    rows: gates.steps.map((step) => [step.name, words[step.result] ?? step.result, step.seconds ?? '-']),
  };
}

export function testSection(run) {
  const { tests, causes } = toEntry(run, null);
  const outcomes = Object.entries(tests);
  if (outcomes.length === 0)
    return missing('Last test run', 'The last run has no finished tests.', 'npm test');
  const of = (wanted) => outcomes.filter(([, outcome]) => outcome === wanted);
  const failed = of('fail');
  const flaky = of('flaky');
  const skipped = run.results.filter((result) => result.status === 'skipped').length;
  const parts = [`${of('pass').length} of ${plural(outcomes.length, 'test')} passed`];
  if (failed.length > 0) parts.push(`${failed.length} failed`);
  if (flaky.length > 0) parts.push(`${flaky.length} flaky`);
  if (skipped > 0) parts.push(`${skipped} skipped`);
  let state = 'good';
  if (flaky.length > 0 || skipped > 0) state = 'attention';
  if (failed.length > 0) state = 'problem';
  return {
    title: 'Last test run',
    state,
    summary: `${parts.join(', ')}.`,
    command: 'npm test',
    columns: ['Test', 'Result', 'Likely cause'],
    rows: [
      ...failed.map(([id]) => [id, 'Failed', causes[id] ?? '-']),
      ...flaky.map(([id]) => [id, 'Flaky', causes[id] ?? '-']),
    ],
  };
}

export function proofSection({ summary, results, leftOut = [], excluded = [], notRun = [], unstable = [] }) {
  if (summary.score === null)
    return missing('Proof run', 'The proof run could not judge a single break.', 'npm run prove');
  const total = summary.caught + summary.missed;
  const notJudged = summary.notJudged > 0 ? ` ${summary.notJudged} could not be judged.` : '';
  const gaps = [];
  if (leftOut.length > 0) gaps.push(`${plural(leftOut.length, 'break')} not tried`);
  if (excluded.length + unstable.length > 0)
    gaps.push(`${plural(excluded.length + unstable.length, 'test')} not counted (failing or unstable)`);
  if (notRun.length > 0) gaps.push(`${plural(notRun.length, 'test')} not run`);
  const partial = gaps.length > 0 ? ` Only a part: ${gaps.join(', ')}.` : '';
  return {
    title: 'Proof run',
    state: summary.missed > 0 || gaps.length > 0 ? 'attention' : 'good',
    summary: `Score ${summary.score}%: the app was broken on purpose ${plural(total, 'time')} and the tests noticed ${summary.caught}.${notJudged}${partial}`,
    command: 'npm run prove',
    columns: ['Break that no test noticed', 'Tests that stayed green'],
    rows: results
      .filter((result) => result.verdict === 'missed')
      .map((result) => [result.title, result.survived.join('\n')]),
  };
}

export function requirementSection({ requirements }) {
  if (requirements.length === 0)
    return missing('Requirements', 'docs/requirements.csv has no requirements yet.', 'npm run trace');
  const isProblem = ({ priority, status }) =>
    status === 'FAILING' || (priority === 'P1' && status === 'NOT COVERED');
  const verified = requirements.filter(({ status }) => status === 'verified').length;
  let state = verified === requirements.length ? 'good' : 'attention';
  if (requirements.some(isProblem)) state = 'problem';
  const words = { 'NOT COVERED': 'No test', FAILING: 'Failing', covered: 'Has tests, no result' };
  return {
    title: 'Requirements',
    state,
    summary: `${verified} of ${plural(requirements.length, 'requirement')} verified by a passing test.`,
    command: 'npm run trace',
    columns: ['Requirement', 'Priority', 'Status', 'Tests'],
    rows: requirements.map((item) => [
      `${item.id} ${item.title}`,
      item.priority || '-',
      words[item.status] ?? item.status[0].toUpperCase() + item.status.slice(1),
      item.tests.length,
    ]),
  };
}

export function auditSection({ filesScanned, structureChecked, counts, findings, ignored }) {
  if (filesScanned === 0)
    return missing('Code audit', 'No test code found in src/ or tests/.', 'npm run audit');
  const shown = findings.filter((finding) => finding.severity !== 'info');
  let state = counts.warn > 0 || !structureChecked ? 'attention' : 'good';
  if (counts.error > 0) state = 'problem';
  const note = structureChecked
    ? ''
    : ' Tests that cannot fail were not looked for: TypeScript is not installed.';
  return {
    title: 'Code audit',
    state,
    summary: `${plural(filesScanned, 'file')} read: ${plural(counts.error, 'error')}, ${plural(counts.warn, 'warning')}, ${ignored.length} ignored with a reason.${note}`,
    command: 'npm run audit',
    columns: ['Where', 'Level', 'Finding'],
    rows: shown.map((item) => [
      `${item.file}:${item.line}`,
      item.severity === 'error' ? 'Error' : 'Warning',
      item.message,
    ]),
  };
}

export function flakeSection({ runs, flaky, broken }) {
  if (runs < 2) return missing('Flake history', 'Needs at least two runs to compare.', 'npm run flakes');
  const recent = flaky.filter((test) => test.cleanSince < RECENT_RUNS);
  const stillBroken = broken.length > 0 ? ` ${plural(broken.length, 'test')} failed in the newest run.` : '';
  return {
    title: 'Flake history',
    state: recent.length > 0 || broken.length > 0 ? 'attention' : 'good',
    summary: `${plural(recent.length, 'test')} flaky in the last ${RECENT_RUNS} runs, ${plural(runs, 'run')} in the history.${stillBroken}`,
    command: 'npm run flakes',
    columns: ['Flaky test, worst first', 'Bad runs', 'Clean runs since', 'Last cause'],
    rows: flaky.map((test) => [test.id, `${test.bad} of ${test.runs}`, test.cleanSince, test.cause ?? '-']),
  };
}

/** Evidence older than the code proves nothing about the code of today. */
export function withAge(section, writtenAt, codeChangedAt) {
  const stale = writtenAt < codeChangedAt;
  return {
    ...section,
    writtenAt,
    stale,
    state: stale && section.state === 'good' ? 'attention' : section.state,
  };
}

export function verdict(sections) {
  const titles = (state) => sections.filter((section) => section.state === state).map(({ title }) => title);
  const problems = titles('problem');
  if (problems.length > 0)
    return { state: 'problem', headline: 'Not ready', detail: `Problems in: ${problems.join(', ')}.` };
  const absent = titles('missing');
  const attention = titles('attention');
  if (absent.length + attention.length > 0) {
    const detail = [
      attention.length > 0 ? `Look at: ${attention.join(', ')}.` : '',
      absent.length > 0 ? `No evidence for: ${absent.join(', ')}.` : '',
    ];
    return { state: 'attention', headline: 'Not fully proven', detail: detail.filter(Boolean).join(' ') };
  }
  return {
    state: 'good',
    headline: 'Proven',
    detail: 'Every check has fresh evidence and none found a problem.',
  };
}

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

const LABELS = { good: 'Good', problem: 'Problem', attention: 'Look at this', missing: 'No evidence' };

const STYLE = `
:root { color-scheme: light dark; --page: #f6f7f9; --card: #fff; --text: #1a1d23; --soft: #59606d; --line: #dfe3e9;
  --good: #17663a; --problem: #b3261e; --attention: #8a5300; --missing: #59606d; }
@media (prefers-color-scheme: dark) { :root { --page: #14161a; --card: #1d2025; --text: #eceef2; --soft: #a4acb9;
  --line: #343941; --good: #6fd198; --problem: #ff938a; --attention: #f2b95c; --missing: #a4acb9; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--text); font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 40px 20px 64px; }
h1, h2, p { margin: 0; }
h1 { font-size: 40px; line-height: 1.15; letter-spacing: -0.02em; }
h2 { font-size: 18px; }
.soft { color: var(--soft); font-size: 14px; }
.lead { margin: 8px 0 32px; font-size: 18px; }
section { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 20px; margin-top: 16px; }
.head { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; }
.state { font-weight: 600; font-size: 14px; white-space: nowrap; }
.good { color: var(--good); } .problem { color: var(--problem); }
.attention { color: var(--attention); } .missing { color: var(--missing); }
section p { margin-top: 6px; }
details { margin-top: 12px; }
summary { cursor: pointer; font-size: 14px; }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 14px; }
th, td { text-align: left; vertical-align: top; padding: 8px 12px 8px 0; border-top: 1px solid var(--line); }
th { color: var(--soft); font-weight: 500; }
td { white-space: pre-line; overflow-wrap: anywhere; min-width: 72px; }
code { font: 13px ui-monospace, monospace; }
@media print { body { background: none; } section { break-inside: avoid; } }
`;

const day = (time) => new Date(time).toISOString().slice(0, 16).replace('T', ' ');

function sectionHtml(section) {
  const lines = [
    '<section>',
    `<div class="head"><h2>${escape(section.title)}</h2><span class="state ${section.state}">${LABELS[section.state]}</span></div>`,
    `<p>${escape(section.summary)}</p>`,
  ];
  if (section.stale)
    lines.push(
      '<p class="attention">Older than the code: something in src/ or tests/ changed after this.</p>',
    );
  const age = section.writtenAt ? `From ${day(section.writtenAt)} UTC. ` : '';
  const action = section.state === 'missing' ? 'Get it with' : 'Repeat with';
  lines.push(`<p class="soft">${age}${action} <code>${escape(section.command)}</code></p>`);
  if (section.rows.length > 0) {
    const row = (cells, tag) =>
      `<tr>${cells.map((cell) => `<${tag}>${escape(cell)}</${tag}>`).join('')}</tr>`;
    const left = section.rows.length - MAX_ROWS;
    lines.push(
      `<details${section.state === 'good' ? '' : ' open'}><summary>Details (${section.rows.length})</summary><div class="scroll"><table>`,
      `<thead>${row(section.columns, 'th')}</thead><tbody>`,
      ...section.rows.slice(0, MAX_ROWS).map((cells) => row(cells, 'td')),
      '</tbody></table></div>',
      left > 0 ? `<p class="soft">And ${left} more.</p>` : '',
      '</details>',
    );
  }
  lines.push('</section>');
  return lines.join('\n');
}

export function toHtml({ project, version, createdAt, sections }) {
  const { state, headline, detail } = verdict(sections);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(`${project}: ${headline}`)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<p class="soft">Test evidence for ${escape(project)}</p>
<h1 class="${state}">${headline}</h1>
<p class="lead">${escape(detail)}</p>
${sections.map(sectionHtml).join('\n')}
<p class="soft" style="margin-top: 24px">Made ${day(createdAt)} UTC. Version: ${escape(version)}.</p>
</main>
</body>
</html>
`;
}

/** The time of the newest file in src/ and tests/. */
function lastCodeChange(folders = ['src', 'tests']) {
  let newest = 0;
  for (const folder of folders.filter((name) => existsSync(name))) {
    for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
      if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
      newest = Math.max(newest, statSync(join(entry.parentPath, entry.name)).mtimeMs);
    }
  }
  return newest;
}

function currentVersion() {
  const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
  const head = git('rev-parse', '--short', 'HEAD');
  if (head.status !== 0) return 'not known (no git commit)';
  return `commit ${head.stdout.trim()}${git('status', '--porcelain').stdout.trim() ? ' with uncommitted changes' : ''}`;
}

function fromFile(title, file, command, build, codeChangedAt) {
  if (!file || !existsSync(file)) return missing(title, 'Not run yet.', command);
  try {
    return withAge(build(file), statSync(file).mtimeMs, codeChangedAt);
  } catch (error) {
    return missing(title, `${file} could not be read: ${error.message}`, command);
  }
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const runTool = (name, args) =>
  spawnSync(process.execPath, [join(HERE, name), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function currentAudit() {
  const { stdout, stderr } = runTool('audit.mjs', ['--json']);
  try {
    return auditSection(JSON.parse(stdout));
  } catch {
    return missing('Code audit', `Could not run: ${stderr.trim().split('\n')[0]}`, 'npm run audit');
  }
}

function currentRequirements(resultFile, codeChangedAt) {
  const title = 'Requirements';
  if (!existsSync('docs/requirements.csv'))
    return missing(title, 'There is no docs/requirements.csv.', 'npm run trace');
  const { status, stderr } = runTool('trace-matrix.mjs', []);
  if (status !== 0) return missing(title, `Could not run: ${stderr.trim().split('\n')[0]}`, 'npm run trace');
  const section = requirementSection(readJson('reports/traceability.json'));
  // The links are read now, the pass or fail comes from the last test run.
  return resultFile ? withAge(section, statSync(resultFile).mtimeMs, codeChangedAt) : section;
}

export function collect() {
  const changed = lastCodeChange();
  const resultFiles = defaultResultFiles();
  const lastRun = resultFiles.at(-1);
  const buildTests = () => {
    const runs = loadRuns(resultFiles);
    return testSection(runs.find((run) => !run.junit) ?? runs[0]);
  };
  const json = (build) => (file) => build(readJson(file));
  return [
    fromFile('Quality gate', 'reports/gates.json', 'npm run verify', json(gateSection), changed),
    fromFile('Last test run', lastRun, 'npm test', buildTests, changed),
    fromFile('Proof run', 'reports/prove.json', 'npm run prove', json(proofSection), changed),
    currentRequirements(
      resultFiles.find((file) => file.endsWith('.xml')),
      changed,
    ),
    currentAudit(),
    fromFile('Flake history', 'reports/flakes.json', 'npm run flakes', json(flakeSection), 0),
  ];
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.info(USAGE);
    return;
  }
  const valid = args.length === 0 || (args.length === 2 && args[0] === '--out' && args[1].endsWith('.html'));
  if (!valid) throw new Error('Only --out <file.html> is supported.');
  if (!existsSync('package.json')) throw new Error('No package.json here. Run this from the project root.');
  const out = args[1] ?? 'reports/evidence.html';
  const sections = collect();
  const project = readJson('package.json').name ?? 'this project';
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, toHtml({ project, version: currentVersion(), createdAt: Date.now(), sections }));
  const { headline, detail } = verdict(sections);
  console.info(`${headline}. ${detail}\n`);
  for (const section of sections)
    console.info(`  ${section.title.padEnd(15)} ${LABELS[section.state].padEnd(13)} ${section.summary}`);
  console.info(`\nWritten to ${out}`);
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
