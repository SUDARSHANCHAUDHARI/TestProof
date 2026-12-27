/**
 * Reads test results (JUnit XML, Playwright JSON) and names the likely cause of a failure.
 * Used by triage.mjs and flakes.mjs. No dependencies, no network.
 */
import { existsSync, readFileSync } from 'node:fs';

/** The files every test run writes, as far as they exist. */
export const defaultResultFiles = () =>
  ['reports/junit.xml', 'reports/results.json'].filter((file) => existsSync(file));

const CATEGORIES = [
  [
    'config',
    'Configuration',
    /Invalid environment configuration|Cannot navigate to invalid URL|baseURL/i,
    'Fix .env or the CI variables; run from the project root.',
  ],
  [
    'network',
    'Environment / network',
    /net::ERR_|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|getaddrinfo|ETIMEDOUT/i,
    'The app or a dependency was unreachable. Check the environment before touching tests.',
  ],
  [
    'server',
    'Server error (5xx)',
    /\b5\d\d\b[^\n]*(Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)|status(?:Code)?\D{0,12}5\d\d\b|to return 2\d\d, got 5\d\d/i,
    'Backend failure: report it as an app bug with the request id from the trace.',
  ],
  [
    'auth',
    'Authentication / session',
    /\b401\b|\b403\b|Unauthorized|Forbidden|did not reach the signed-in state|session expired|toHaveURL[^\n]*login/i,
    'Expired or wrong session: check credentials, session length (setup warnings) and role.',
  ],
  [
    'page-error',
    'JavaScript error in the app',
    /uncaught exceptions in the page/i,
    'The page threw: an app bug unless it comes from a third-party script (ignoredPageErrors).',
  ],
  [
    'visual',
    'Visual difference',
    /Screenshot comparison failed|toHaveScreenshot|pixels? \(ratio[^)]*\) (are|is) different/i,
    'Open the diff image. Intended change: npm run test:visual:update; otherwise a UI regression.',
  ],
  [
    'contract',
    'API contract',
    /Schema validation failed|ZodError|toMatchSchema|does not match the schema/i,
    'The response shape changed: confirm with the API owners, then update the schema or report it.',
  ],
  [
    'strict',
    'Ambiguous locator',
    /strict mode violation/i,
    'The locator matches several elements: scope it to a region or filter it, never use .first() blindly.',
  ],
  [
    'closed',
    'Test lifecycle',
    /Target page, context or browser has been closed|Test ended|has been closed/i,
    'Usually a missing await or an action after the test finished. Lint with no-floating-promises.',
  ],
  [
    'mismatch',
    'Unexpected value or page',
    /Expected[^\n]*:[\s\S]*Received[^\n]*:/,
    'The app showed something else: decide app bug vs outdated expectation from the trace, never weaken it.',
  ],
  [
    'locator',
    'Element not found / not actionable',
    /waiting for (locator|getBy)|locator\.\w+: Timeout|element is not (visible|enabled|stable)|intercepts pointer events/i,
    'Compare the locator with the trace DOM snapshot: changed UI, wrong page, or a missing wait for state.',
  ],
  [
    'test-timeout',
    'Test timeout',
    /Test timeout of \d+ms exceeded|Exceeded timeout of \d+ ms/i,
    'Look at the step that hung in the trace; slow app or a wait for something that never happens.',
  ],
  [
    'assertion',
    'Assertion mismatch',
    /expect\(|Expected[:\s]|Received[:\s]|toBe|toEqual|toHave/i,
    'The app behaved differently: decide app bug vs outdated expectation from the trace, never weaken it.',
  ],
];

export const categorize = (message) =>
  CATEGORIES.find(([, , pattern]) => pattern.test(message)) ?? [
    'other',
    'Other',
    null,
    'Read the trace and the first error line.',
  ];

const decode = (text) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const stripAnsi = (text) => text.replace(ANSI, '');
const attr = (tag, name) => decode(tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '');

/** @returns {{ id: string, title: string, file: string, status: string, retried: boolean, message: string, seconds: number }[]} */
function readJunit(text) {
  const results = [];
  for (const match of text.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const [, attrs, , body = ''] = match;
    const title = attr(attrs, 'name');
    const file = attr(attrs, 'file') || attr(attrs, 'classname');
    const failure = body.match(/<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/);
    const status = failure ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed';
    const message = failure
      ? stripAnsi(decode(`${attr(failure[2], 'message')}\n${failure[3] ?? ''}`)).trim()
      : '';
    results.push({
      id: `${file} › ${title}`,
      title,
      file,
      status,
      retried: false,
      message,
      seconds: Number(attr(attrs, 'time')) || 0,
    });
  }
  return results;
}

function readPlaywrightJson(text) {
  const results = [];
  const walk = (suite, path) => {
    for (const child of suite.suites ?? []) walk(child, child.title ? [...path, child.title] : path);
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const attempts = test.results ?? [];
        const last = attempts.at(-1);
        const failed = attempts.find(
          (attempt) => attempt.status !== 'passed' && attempt.status !== 'skipped',
        );
        const status =
          test.status === 'flaky'
            ? 'flaky'
            : test.status === 'unexpected'
              ? 'failed'
              : test.status === 'skipped'
                ? 'skipped'
                : 'passed';
        const errors = (failed?.errors ?? []).map((error) => error.message ?? '').join('\n');
        const title = [...path.slice(1), spec.title].join(' › ');
        results.push({
          id: `${spec.file} › ${test.projectName ? `[${test.projectName}] ` : ''}${title}`,
          title,
          file: spec.file,
          status,
          retried: attempts.length > 1,
          message: stripAnsi(errors).trim(),
          seconds: (last?.duration ?? 0) / 1000,
        });
      }
    }
  };
  walk(JSON.parse(text), []);
  return results;
}

/**
 * Reads result files, one entry per run. Playwright writes JUnit and JSON for the same run: the JSON report wins (it
 * knows projects and retries), so a JUnit file whose tests all appear in a JSON report is not counted again.
 */
export function loadRuns(files) {
  const parsed = files.map((file) => {
    const text = readFileSync(file, 'utf8');
    const junit = text.trimStart().startsWith('<');
    return { file, text, junit, results: junit ? readJunit(text) : readPlaywrightJson(text) };
  });
  const fileOf = (path) => path.split(/[\\/]/).slice(-2).join('/');
  const key = (r) => `${fileOf(r.file)}|${r.title.split(' › ').at(-1)}`;
  const jsonKeys = new Set(parsed.filter((run) => !run.junit).flatMap((run) => run.results.map(key)));
  return parsed.filter(
    (run) => !run.junit || jsonKeys.size === 0 || !run.results.every((r) => jsonKeys.has(key(r))),
  );
}
