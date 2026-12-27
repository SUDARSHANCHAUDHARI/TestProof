#!/usr/bin/env node
/**
 * Proves that the tests notice a broken app. It runs the suite once to see what each test uses, then breaks one
 * thing at a time (server errors, wrong numbers, wrong text, empty lists, lost writes, dead buttons), runs the
 * tests that use it, and reports which breaks nobody noticed. The app and the tests are not changed.
 *
 *   node scripts/prove.mjs [options] [-- runner options, e.g. --project=chromium]
 *
 *   --allow-host <host>    also run against this test environment (default: this computer only)
 *   --allow-write <path>   let writes to this path through while something is broken, e.g. /api/login ("all": every path)
 *   --kinds <a,b>          only these breaks: error, numbers, text, empty, lost-write, dead-button
 *   --skip <text>          leave out breaks whose description contains this text
 *   --max <n>              try at most n breaks (default 40)
 *   --min-score <n>        exit 1 when the score is lower
 *   --env <a,b>            variables that hold the app addresses (default BASE_URL,API_URL)
 *   --list                 show the planned breaks and stop
 *
 * Reads the addresses from the environment or .env. Works with Playwright and Jest.
 * Writes reports/prove.md and reports/prove.json. Exit code: 0 done, 1 below --min-score, 2 could not run.
 * No dependencies.
 */
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { changeJson, startProxies } from './prove-proxy.mjs';

export const KINDS = {
  error: ({ label }) => `${label} answers with a server error`,
  numbers: ({ label }) => `${label} returns wrong numbers`,
  text: ({ label }) => `${label} returns wrong text`,
  empty: ({ label }) => `${label} returns an empty list`,
  'lost-write': ({ label }) => `${label} says OK but saves nothing`,
  'dead-button': ({ name, path }) => `Button "${name}" on ${path} does nothing`,
};

class UsageError extends Error {}

// ---------------------------------------------------------------- options

export function parseOptions(argv) {
  const options = {
    allowHost: [],
    allowWrite: [],
    skip: [],
    kinds: Object.keys(KINDS),
    env: ['BASE_URL', 'API_URL'],
    max: 40,
    minScore: 0,
    list: false,
    runnerArgs: [],
  };
  const args = [...argv];
  const number = (flag, value) => {
    if (!/^\d+$/.test(value)) throw new UsageError(`${flag} needs a number`);
    return Number(value);
  };
  while (args.length > 0) {
    const flag = args.shift();
    if (flag === '--') {
      options.runnerArgs = args.splice(0);
      break;
    }
    if (flag === '--list') {
      options.list = true;
      continue;
    }
    const value = args.shift();
    if (value === undefined || value.startsWith('--')) throw new UsageError(`${flag} needs a value`);
    if (flag === '--allow-host') options.allowHost.push(value.toLowerCase());
    else if (flag === '--allow-write') options.allowWrite.push(value);
    else if (flag === '--skip') options.skip.push(value.toLowerCase());
    else if (flag === '--kinds') options.kinds = value.split(',');
    else if (flag === '--env') options.env = value.split(',');
    else if (flag === '--max') options.max = number(flag, value);
    else if (flag === '--min-score') options.minScore = number(flag, value);
    else throw new UsageError(`Unknown option ${flag}`);
  }
  const unknown = options.kinds.filter((kind) => !(kind in KINDS));
  if (unknown.length > 0) {
    throw new UsageError(`Unknown kind: ${unknown.join(', ')}. Valid: ${Object.keys(KINDS).join(', ')}`);
  }
  return options;
}

/** Only this computer is allowed by default. Any other host must be named in full. */
export function isAllowedHost(hostname, allowed) {
  const host = hostname.toLowerCase();
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(host) ||
    host.endsWith('.localhost') ||
    allowed.includes(host)
  );
}

export function writeRule(allowed) {
  if (allowed.includes('all')) return () => true;
  return (path) =>
    allowed.some((prefix) => path === prefix || path.startsWith(`${prefix.replace(/\/$/, '')}/`));
}

/** Reads only the named variables. The rest of .env is never kept or shown. */
function readAddresses(names) {
  const file = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
  const addresses = {};
  for (const name of names) {
    const line = file.match(new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*(.*)$`, 'm'))?.[1] ?? '';
    const fromFile = line.match(/^(['"])(.*?)\1/)?.[2] ?? line.replace(/\s+#.*$/, '').trim();
    const value = process.env[name] || fromFile;
    if (!value) continue;
    if (!URL.canParse(value)) throw new UsageError(`${name} is not a valid address`);
    addresses[name] = value;
  }
  if (Object.keys(addresses).length === 0) {
    throw new UsageError(
      `No app address found. Set ${names.join(' or ')}, or name your variables with --env.`,
    );
  }
  return addresses;
}

// ---------------------------------------------------------------- test runners

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function readPlaywrightResults(json, cwd = process.cwd()) {
  const tests = [];
  const visit = (suite, parents) => {
    for (const spec of suite.specs ?? []) {
      const file = relative(cwd, resolve(json.config.rootDir, spec.file));
      for (const test of spec.tests) {
        const result = test.results.at(-1);
        if (!result) continue;
        const outcome =
          result.status === 'skipped' ? 'skipped' : test.status === 'expected' ? 'passed' : 'failed';
        tests.push({
          id: `${file}:${spec.line} ${[...parents, spec.title].join(' > ')}${test.projectName ? ` [${test.projectName}]` : ''}`,
          select: `${escapeRegExp(file)}:${spec.line}`,
          start: Date.parse(result.startTime),
          outcome,
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child, [...parents, child.title]);
  };
  for (const suite of json.suites) visit(suite, []);
  return tests;
}

export function readJestResults(json, cwd = process.cwd()) {
  return json.testResults.flatMap((file) => {
    // beforeAll runs before the first test starts, so that test starts with its file.
    const first = Math.min(...file.assertionResults.flatMap((test) => test.startAt ?? []));
    return file.assertionResults.map((test) => ({
      id: `${relative(cwd, file.name)} ${test.fullName}`,
      select: { file: file.name, name: test.fullName },
      start: test.startAt === first ? (file.startTime ?? first) : (test.startAt ?? file.startTime),
      outcome: { passed: 'passed', failed: 'failed' }[test.status] ?? 'skipped',
    }));
  });
}

const RUNNERS = {
  playwright: {
    cli: '@playwright/test/cli',
    read: readPlaywrightResults,
    args: (tests) => [
      'test',
      ...new Set(tests?.map((test) => test.select)),
      '--retries=0',
      '--reporter=json',
    ],
    inOrder: '--workers=1',
    env: (file) => ({ PLAYWRIGHT_JSON_OUTPUT_FILE: file, PLAYWRIGHT_JSON_OUTPUT_NAME: file }),
  },
  jest: {
    cli: 'jest/bin/jest',
    read: readJestResults,
    args: (tests, file) => [
      ...(tests
        ? [
            '--runTestsByPath',
            ...new Set(tests.map((test) => test.select.file)),
            '-t',
            `^(${tests.map((test) => escapeRegExp(test.select.name)).join('|')})$`,
          ]
        : []),
      '--json',
      `--outputFile=${file}`,
      '--reporters=default',
    ],
    inOrder: '--runInBand',
    env: () => ({}),
  },
};

function findRunner() {
  const name = readdirSync('.').some((file) => /^playwright\.config\.[cm]?[jt]s$/.test(file))
    ? 'playwright'
    : 'jest';
  try {
    return {
      ...RUNNERS[name],
      cli: createRequire(join(process.cwd(), 'package.json')).resolve(RUNNERS[name].cli),
    };
  } catch {
    throw new UsageError(`${name} is not installed here. Run this from the root of the test project.`);
  }
}

let child = null;

async function runTests(runner, env, { tests, inOrder = false, extra = [] }) {
  const folder = mkdtempSync(join(tmpdir(), 'testproof-'));
  const file = join(folder, 'results.json');
  try {
    const args = [runner.cli, ...runner.args(tests, file), ...(inOrder ? [runner.inOrder] : []), ...extra];
    const output = await new Promise((done, reject) => {
      child = spawn(process.execPath, args, { env: { ...process.env, ...env, ...runner.env(file) } });
      let text = '';
      const collect = (chunk) => (text = (text + chunk).slice(-4000));
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
      child.on('error', reject);
      child.on('close', () => done(text));
    });
    if (!existsSync(file)) throw new Error(`The test runner gave no results:\n${output.trim()}`);
    return runner.read(JSON.parse(readFileSync(file, 'utf8')));
  } finally {
    child = null;
    rmSync(folder, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- planning and judging

/** Gives every recorded request to the test that was running. The tests must have run one by one. */
export function assignTraffic(tests, log) {
  const ordered = [...tests].sort((a, b) => a.start - b.start);
  return log.map((entry) => ({ ...entry, test: ordered.findLast((test) => test.start <= entry.time)?.id }));
}

const LOGIN_ANSWER = /"[^"]*(token|jwt|session)[^"]*"\s*:/i;
const isLogin = (entry) => entry.isWrite && (entry.setsCookie || LOGIN_ANSWER.test(entry.body ?? ''));

function kindsFor(entry) {
  if (entry.method === 'CLICK') return entry.name ? ['dead-button'] : [];
  if (entry.method === 'OPTIONS' || entry.method === 'HEAD' || entry.status >= 400) return [];
  const isJson = entry.type.includes('json');
  if (entry.isWrite) {
    // Replaying a login would hand out an old session, so a login is never a lost write.
    const canReplay = (isJson || entry.status === 204) && !isLogin(entry);
    return canReplay ? ['error', 'lost-write'] : ['error'];
  }
  if (!isJson) return [];
  return ['error', ...['numbers', 'text', 'empty'].filter((kind) => changeJson(entry.body, kind) !== null)];
}

/** Turns recorded traffic into a list of breaks, each with the tests that use the broken part. */
export function planBreaks(traffic, options) {
  const breaks = new Map();
  for (const entry of traffic) {
    if (!entry.test) continue;
    for (const kind of kindsFor(entry)) {
      if (!options.kinds.includes(kind)) continue;
      const { origin, method, path, name } = entry;
      const id = [kind, origin, method, path, name].join(' ');
      const planned = breaks.get(id) ?? {
        kind,
        origin,
        method,
        path,
        name,
        title: KINDS[kind]({ label: `${method} ${path}`, path, name }),
        sample: { status: entry.status, type: entry.type, body: entry.body },
        tests: new Set(),
      };
      planned.tests.add(entry.test);
      breaks.set(id, planned);
    }
  }
  const all = [...breaks.values()].filter(
    ({ title }) => !options.skip.some((text) => title.toLowerCase().includes(text)),
  );
  // Take one break of each kind in turn, so --max never drops a whole kind.
  const queues = options.kinds.map((kind) => all.filter((item) => item.kind === kind));
  const mixed = [];
  while (mixed.length < all.length)
    for (const queue of queues) if (queue.length > 0) mixed.push(queue.shift());
  return { planned: mixed.slice(0, options.max), leftOut: mixed.slice(options.max) };
}

/** Tests that need a locked write other than the broken one. The lock makes them fail, which proves nothing. */
export function testsNeedingWrites(item, traffic) {
  const isTarget = (entry) =>
    entry.origin === item.origin && entry.method === item.method && entry.path === item.path;
  const locked = traffic.filter((entry) => entry.isLocked && !isTarget(entry));
  // Tests often share one login. Run on its own, a test then logs in itself, which the first run did not show.
  return new Set((locked.some(isLogin) ? traffic : locked).map((entry) => entry.test));
}

/** Decides what one run says about one break. */
export function judge(item, results, { hits, blocked }, needWrites = new Set()) {
  const used = results.filter((test) => item.tests.has(test.id));
  const allFailed = results.filter((test) => test.outcome === 'failed').map((test) => test.id);
  const failed = blocked.length > 0 ? allFailed.filter((id) => !needWrites.has(id)) : allFailed;
  const survived = used.filter((test) => test.outcome === 'passed').map((test) => test.id);
  const base = { kind: item.kind, title: item.title, caughtBy: failed, survived };
  const needsWrite = `needs a blocked write: ${[...new Set(blocked)].join(', ')}`;
  if (hits === 0) {
    const reason = blocked.length > 0 ? needsWrite : 'the tests did not reach it this time';
    return { ...base, verdict: 'not judged', reason };
  }
  if (failed.length > 0) return { ...base, verdict: 'caught' };
  if (allFailed.length > 0) return { ...base, verdict: 'not judged', reason: needsWrite };
  if (survived.length === 0) return { ...base, verdict: 'not judged', reason: 'no test finished' };
  return { ...base, verdict: 'missed' };
}

/** A test that also fails when nothing is broken proves nothing, so its catches do not count. */
export function dropUnstable(results, unstable) {
  return results.map((result) => {
    if (result.verdict !== 'caught') return result;
    const caughtBy = result.caughtBy.filter((id) => !unstable.includes(id));
    if (caughtBy.length > 0) return { ...result, caughtBy };
    return {
      ...result,
      caughtBy,
      verdict: 'not judged',
      reason: 'the test also fails when nothing is broken',
    };
  });
}

export function summarise(results) {
  const count = (verdict) => results.filter((result) => result.verdict === verdict).length;
  const caught = count('caught');
  const missed = count('missed');
  const tests = new Map();
  for (const { verdict, caughtBy, survived } of results) {
    if (verdict === 'not judged') continue;
    for (const id of [...caughtBy, ...survived]) {
      const test = tests.get(id) ?? { id, noticed: 0, met: 0 };
      test.met++;
      if (caughtBy.includes(id)) test.noticed++;
      tests.set(id, test);
    }
  }
  return {
    score: caught + missed === 0 ? null : Math.round((caught / (caught + missed)) * 100),
    caught,
    missed,
    notJudged: count('not judged'),
    // Weakest first: a good test can hide a weak one in the overall score.
    tests: [...tests.values()].sort(
      (a, b) => a.noticed / a.met - b.noticed / b.met || a.id.localeCompare(b.id),
    ),
  };
}

export function toMarkdown({ summary, results, leftOut, excluded, notRun = [], unstable }) {
  const unknown = [
    ...(summary.notJudged > 0 ? [`breaks not judged: ${summary.notJudged}`] : []),
    ...(leftOut.length > 0 ? [`breaks not tried: ${leftOut.length}`] : []),
    ...(excluded.length > 0 ? [`failing tests: ${excluded.length}`] : []),
    ...(notRun.length > 0 ? [`tests that did not run: ${notRun.length}`] : []),
  ];
  const section = (title, lines) => (lines.length > 0 ? ['', `## ${title}`, '', ...lines] : []);
  const of = (verdict) => results.filter((result) => result.verdict === verdict);
  return [
    '# Proof report',
    '',
    summary.score === null
      ? '**No score:** no break could be judged.'
      : `**Score: ${summary.score}%.** The tests noticed ${summary.caught} of ${summary.caught + summary.missed} judged breaks.`,
    ...(unknown.length > 0 ? ['', `**Not in the score:** ${unknown.join(', ')}. See the lists below.`] : []),
    ...section(
      'Missed: the app was broken and every test stayed green',
      of('missed').flatMap((item) => [`- ${item.title}`, ...item.survived.map((id) => `  - passed: ${id}`)]),
    ),
    ...section(
      'Each test, weakest first (breaks noticed / breaks in something it uses)',
      summary.tests.map(({ id, noticed, met }) => `- ${noticed}/${met} ${id}`),
    ),
    ...section(
      'Caught',
      of('caught').map((item) => `- ${item.title} (${item.caughtBy.length} failed)`),
    ),
    ...section(
      'Not judged',
      of('not judged').map((item) => `- ${item.title}: ${item.reason}`),
    ),
    ...section(
      'Not tried (over --max)',
      leftOut.map((title) => `- ${title}`),
    ),
    ...section(
      'Left out: these tests did not pass before anything was broken',
      excluded.map((id) => `- ${id}`),
    ),
    ...section(
      'Did not run: skipped, or a test they depend on failed',
      notRun.map((id) => `- ${id}`),
    ),
    ...section(
      'Unstable: these tests failed at the end, with nothing broken',
      unstable.map((id) => `- ${id}`),
    ),
    '',
  ].join('\n');
}

// ---------------------------------------------------------------- main

async function main(options) {
  const addresses = readAddresses(options.env);
  const origins = [...new Set(Object.values(addresses).map((value) => new URL(value).origin))];
  for (const origin of origins) {
    const { hostname } = new URL(origin);
    if (!isAllowedHost(hostname, options.allowHost)) {
      throw new UsageError(
        `${hostname} is not on this computer, so nothing was run. If it is a test environment, add: --allow-host ${hostname}`,
      );
    }
  }

  const runner = findRunner();
  const proxy = await startProxies(origins, { canWrite: writeRule(options.allowWrite) });
  const env = Object.fromEntries(
    Object.entries(addresses).map(([name, value]) => {
      const { origin } = new URL(value);
      return [name, proxy.urlFor(origin) + value.slice(origin.length)];
    }),
  );
  const run = (settings) => runTests(runner, env, { extra: options.runnerArgs, ...settings });

  try {
    console.info('Running the tests once with nothing broken...');
    const baseline = await run({ inOrder: true });
    const passing = baseline.filter((test) => test.outcome === 'passed');
    const excluded = baseline.filter((test) => test.outcome === 'failed').map((test) => test.id);
    const notRun = baseline.filter((test) => test.outcome === 'skipped').map((test) => test.id);
    if (passing.length === 0)
      throw new UsageError('No test passes when nothing is broken. Fix the suite first.');
    const traffic = assignTraffic(baseline, proxy.state.log);
    if (traffic.length === 0) {
      throw new UsageError(
        `The tests never used ${Object.keys(addresses).join(' or ')}. The test configuration must read the app address from there.`,
      );
    }

    const passingIds = new Set(passing.map((test) => test.id));
    const { planned, leftOut } = planBreaks(
      traffic.filter((entry) => passingIds.has(entry.test)),
      options,
    );
    console.info(`${passing.length} tests pass. ${planned.length} breaks to try.\n`);
    if (options.list) {
      for (const item of planned) console.info(`  ${item.title} (${item.tests.size} tests)`);
      return 0;
    }

    let results = [];
    for (const [index, item] of planned.entries()) {
      proxy.reset(item);
      let result;
      try {
        const outcome = await run({ tests: passing.filter((test) => item.tests.has(test.id)) });
        result = judge(item, outcome, proxy.state, testsNeedingWrites(item, traffic));
      } catch (error) {
        const reason = error.message.split('\n')[0];
        result = {
          kind: item.kind,
          title: item.title,
          caughtBy: [],
          survived: [],
          verdict: 'not judged',
          reason,
        };
      }
      results.push(result);
      const note = result.reason ? ` (${result.reason})` : '';
      console.info(
        `[${index + 1}/${planned.length}] ${result.verdict.toUpperCase().padEnd(10)} ${item.title}${note}`,
      );
    }

    console.info('\nRunning the tests again with nothing broken...');
    proxy.reset();
    const after = await run({ inOrder: true });
    const unstable = after
      .filter((test) => passingIds.has(test.id) && test.outcome === 'failed')
      .map((test) => test.id);
    results = dropUnstable(results, unstable);

    const summary = summarise(results);
    const report = {
      summary,
      results,
      leftOut: leftOut.map((item) => item.title),
      excluded,
      notRun,
      unstable,
    };
    mkdirSync('reports', { recursive: true });
    writeFileSync('reports/prove.json', `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync('reports/prove.md', toMarkdown(report));

    console.info(`\n${toMarkdown(report)}`);
    if (results.some((result) => result.reason?.startsWith('needs a blocked write'))) {
      console.info(
        'To judge breaks that need a write, allow it on a test environment, e.g. --allow-write /api/login',
      );
    }
    console.info('Saved: reports/prove.md, reports/prove.json');
    if (options.minScore > 0 && (summary.score ?? 0) < options.minScore) {
      console.error(`\nThe score is below ${options.minScore}%.`);
      return 1;
    }
    return 0;
  } finally {
    proxy.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    const source = readFileSync(process.argv[1], 'utf8');
    console.info(source.slice(source.indexOf('/**') + 4, source.indexOf(' */')).replace(/^ \* ?/gm, ''));
    process.exit(0);
  }
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      child?.kill();
      process.exit(130);
    });
  }
  try {
    process.exitCode = await main(parseOptions(process.argv.slice(2)));
  } catch (error) {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 2;
  }
}
