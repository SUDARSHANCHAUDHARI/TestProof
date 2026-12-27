import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import vm from 'node:vm';
import { TEMPLATES, tempDir } from './helpers.mjs';

const SCRIPT = join(TEMPLATES, 'shared', 'scripts', 'prove.mjs');
const { changeJson, learnIds, pathPattern, startProxies } = await import(join(TEMPLATES, 'shared', 'scripts', 'prove-proxy.mjs'));
const {
  assignTraffic, dropUnstable, isAllowedHost, judge, parseOptions, planBreaks, readJestResults, summarise,
  testsNeedingWrites, toMarkdown, writeRule,
} = await import(SCRIPT);

// A small app that counts the writes it really receives.
let app;
let origin;
let saved = [];
before(async () => {
  app = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (req.url.startsWith('/accounts/')) return json(200, { id: req.url.split('/')[2], balance: 10 });
    if (req.url === '/') {
      const headers = { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'" };
      return res.writeHead(200, headers).end('<html><head></head><body><button>Go</button></body></html>');
    }
    if (req.method === 'POST') {
      saved.push(body);
      return json(201, { id: saved.length, note: body });
    }
    return json(200, { items: [{ id: 7, name: 'Lamp', price: 25 }], self: `${origin}/items` });
  });
  await new Promise((resolve) => app.listen(0, 'localhost', resolve));
  origin = `http://localhost:${app.address().port}`;
});
beforeEach(() => {
  saved = [];
});
after(() => app.close());

test('changes content but never ids, links or dates', () => {
  const text = '{"id":7,"price":"9.50","name":"Lamp","url":"/a","createdAt":"2026-01-01"}';
  assert.equal(changeJson(text, 'numbers'), text.replace('9.50', '10.50'));
  assert.equal(changeJson(text, 'text'), text.replace('Lamp', 'pmaL'));
  assert.equal(changeJson('{"items":[1,2]}', 'empty'), '{"items":[]}');
  assert.equal(changeJson('{"id":7}', 'numbers'), null, 'nothing to change');
  assert.equal(changeJson('not json', 'text'), null);
});

test('groups addresses that differ only by id', () => {
  assert.equal(pathPattern('/users/42/orders'), '/users/:id/orders');
  assert.equal(pathPattern('/api/v1/users'), '/api/v1/users');
});

test('learns short random ids from the answers and leaves words alone', () => {
  const ids = new Set();
  learnIds('{"results":[{"id":"a3TVorGeGe","userId":"mnSCMa_Zzf","likeIds":["pV5-39hTKv"],"name":"Checking1"}]}', ids);
  learnIds('{"id":"accounts"}', ids);
  learnIds('not json', ids);
  assert.deepEqual([...ids], ['a3TVorGeGe', 'mnSCMa_Zzf', 'pV5-39hTKv']);
  assert.equal(pathPattern('/bankAccounts/mnSCMa_Zzf', ids), '/bankAccounts/:id');
  assert.equal(pathPattern('/checkAuth/accounts', ids), '/checkAuth/accounts');
});

test('the proxy breaks a record it only knows by a short random id', async () => {
  const proxy = await startProxies([origin]);
  try {
    const account = `${proxy.urlFor(origin)}/accounts/a3TVorGeGe`;
    await fetch(account);
    assert.equal(proxy.state.log[0].path, '/accounts/:id', 'the first request already counts');
    proxy.reset({ origin, method: 'GET', path: '/accounts/:id', kind: 'numbers' });
    assert.equal((await (await fetch(account)).json()).balance, 11);
    assert.equal(proxy.state.hits, 1);
  } finally {
    proxy.close();
  }
});

test('jest: traffic of beforeAll belongs to its own file', () => {
  const file = (name, startTime, starts) => ({
    name: `/p/${name}`,
    startTime,
    assertionResults: starts.map((startAt, i) => ({ fullName: `t${i}`, startAt, status: startAt ? 'passed' : 'pending' })),
  });
  const testResults = [file('a.test.ts', 100, [150, 160]), file('b.test.ts', 200, [null, 250, 260])];
  const tests = readJestResults({ testResults }, '/p');
  const log = [120, 155, 170, 220, 255, 270].map((time) => ({ time }));
  assert.deepEqual(assignTraffic(tests, log).map((entry) => entry.test), [
    'a.test.ts t0', 'a.test.ts t0', 'a.test.ts t1', 'b.test.ts t1', 'b.test.ts t1', 'b.test.ts t2',
  ]);
});

test('a shared login that is blocked never counts as a caught break', () => {
  const entry = { origin, method: 'GET', path: '/items', test: 'second' };
  const login = { origin, method: 'POST', path: '/login', isWrite: true, isLocked: true, body: '{"token":"x"}', test: 'first' };
  const item = { kind: 'numbers', title: 'x', origin, method: 'GET', path: '/items', tests: new Set(['second']) };
  const need = testsNeedingWrites(item, [login, entry]);
  const failed = [{ id: 'second', outcome: 'failed' }];
  assert.equal(judge(item, failed, { hits: 1, blocked: ['POST /login'] }, need).verdict, 'not judged');
  assert.equal(judge(item, failed, { hits: 1, blocked: [] }, need).verdict, 'caught');
});

test('the report says next to the score what the score leaves out', () => {
  const report = (notJudged, leftOut, notRun) =>
    toMarkdown({ summary: { score: 100, caught: 2, missed: 0, notJudged, tests: [] }, results: [], leftOut, excluded: [], notRun, unstable: [] });
  assert.match(report(27, ['x']), /2 of 2 judged breaks\.\n\n\*\*Not in the score:\*\* breaks not judged: 27, breaks not tried: 1\./);
  assert.match(report(0, [], ['ui test']), /tests that did not run: 1\.[^]*## Did not run[^]*- ui test/);
  assert.doesNotMatch(report(0, []), /Not in the score/);
});

test('calls to an address the page builds itself still go through the proxy', async () => {
  const proxy = await startProxies([origin]);
  try {
    const html = await (await fetch(proxy.urlFor(origin))).text();
    const sent = [];
    class XMLHttpRequest {
      open(method, address) {
        sent.push(String(address));
      }
    }
    const window = {
      addEventListener() {},
      fetch: async (address, init) => sent.push(`${init?.method ?? 'GET'} ${address} ${init?.body ? Buffer.from(init.body) : ''}`.trim()),
    };
    const location = new URL(`${proxy.urlFor(origin)}/page`);
    vm.runInNewContext(html.match(/<script>([^]*?)<\/script>/)[1], { window, location, URL, Request, XMLHttpRequest });
    await window.fetch(`${origin}/items?x=1`);
    await window.fetch(new Request(`${origin}/items`, { method: 'POST', body: 'one' }));
    await window.fetch('/items');
    await window.fetch('https://example.com/a');
    new XMLHttpRequest().open('GET', `${origin}/items`);
    const local = proxy.urlFor(origin);
    assert.deepEqual(sent, [
      `GET ${local}/items?x=1`, `POST ${local}/items one`, 'GET /items', 'GET https://example.com/a', `${local}/items`,
    ]);
  } finally {
    proxy.close();
  }
});

test('allows only this computer unless a host is named in full', () => {
  assert.ok(isAllowedHost('localhost', []));
  assert.ok(isAllowedHost('127.0.0.1', []));
  assert.ok(!isAllowedHost('shop.example.com', []));
  assert.ok(!isAllowedHost('localhost.example.com', []));
  assert.ok(isAllowedHost('test.example.com', ['test.example.com']));
  assert.ok(!isAllowedHost('shop.example.com', ['example.com']), 'a parent domain is not enough');
});

test('allows writes by whole path parts', () => {
  const canWrite = writeRule(['/api/login']);
  assert.ok(canWrite('/api/login'));
  assert.ok(canWrite('/api/login/mfa'));
  assert.ok(!canWrite('/api/login-history'));
  assert.ok(!writeRule([])('/api/login'));
});

test('rejects options it does not understand', () => {
  assert.throws(() => parseOptions(['--allowhost', 'x']), /Unknown option/);
  assert.throws(() => parseOptions(['--allow-host', '--list']), /needs a value/);
  assert.throws(() => parseOptions(['--kinds', 'fire']), /Unknown kind/);
  assert.deepEqual(parseOptions(['--', '--project=chromium']).runnerArgs, ['--project=chromium']);
});

test('the proxy passes traffic through and records it', async () => {
  const proxy = await startProxies([origin]);
  try {
    const url = proxy.urlFor(origin);
    const data = await (await fetch(`${url}/items`)).json();
    assert.equal(data.items[0].name, 'Lamp');
    assert.equal(data.self, `${url}/items`, 'links stay on the proxy');
    await fetch(`${url}/orders`, { method: 'POST', body: 'one' });
    assert.deepEqual(saved, ['one'], 'with nothing broken, writes go through');
    assert.deepEqual(
      proxy.state.log.map((entry) => `${entry.method} ${entry.path}`),
      ['GET /items', 'POST /orders'],
    );
    const page = await fetch(url);
    assert.match(await page.text(), /<head><script>/);
    assert.equal(page.headers.get('content-security-policy'), null);
  } finally {
    proxy.close();
  }
});

test('while something is broken, no write reaches the app unless it was allowed', async () => {
  const proxy = await startProxies([origin], { canWrite: writeRule(['/login']) });
  try {
    const url = proxy.urlFor(origin);
    const post = (path) => fetch(url + path, { method: 'POST', body: path });
    const target = { origin, method: 'GET', path: '/items' };

    proxy.reset({ ...target, kind: 'numbers' });
    assert.equal((await (await fetch(`${url}/items`)).json()).items[0].price, 26);
    assert.equal((await post('/orders')).status, 503);
    assert.equal((await fetch(`${url}/orders`, { method: 'DELETE' })).status, 503);
    assert.equal((await post('/graphql')).status, 503);
    assert.equal((await post('/login')).status, 201);
    assert.deepEqual(saved, ['/login']);
    assert.equal(proxy.state.hits, 1);
    assert.equal(proxy.state.blocked.length, 3);

    proxy.reset({ ...target, kind: 'error' });
    assert.equal((await fetch(`${url}/items`)).status, 500);

    const sample = { status: 201, type: 'application/json', body: '{"id":1}' };
    proxy.reset({ origin, method: 'POST', path: '/orders', kind: 'lost-write', sample });
    assert.deepEqual(await (await post('/orders')).json(), { id: 1 });
    assert.deepEqual(saved, ['/login'], 'a lost write is never saved');
  } finally {
    proxy.close();
  }
});

test('plans each break once, keeps every kind under --max, and never replays a login', () => {
  const entry = { origin, method: 'GET', path: '/items', status: 200, type: 'application/json', body: '[{"n":1}]', test: 'a' };
  const login = { ...entry, method: 'POST', path: '/login', isWrite: true, setsCookie: true };
  const traffic = [entry, { ...entry, test: 'b' }, login];
  const { planned } = planBreaks(traffic, parseOptions([]));
  assert.deepEqual(planned.map((item) => `${item.kind} ${item.path}`).sort(), [
    'empty /items',
    'error /items',
    'error /login',
    'numbers /items',
  ]);
  assert.equal(planned.find((item) => item.kind === 'empty').tests.size, 2);
  const limited = planBreaks(traffic, parseOptions(['--max', '3']));
  assert.equal(new Set(limited.planned.map((item) => item.kind)).size, 3);
  assert.equal(limited.leftOut.length, 1);
});

test('counts only failures that the break itself caused', () => {
  const item = { kind: 'error', title: 'x', tests: new Set(['reads', 'writes']) };
  const results = (reads, writes) => [
    { id: 'reads', outcome: reads },
    { id: 'writes', outcome: writes },
  ];
  const locked = { hits: 1, blocked: ['POST /orders'] };
  const needWrites = new Set(['writes']);
  const verdict = (...args) => judge(item, ...args).verdict;
  assert.equal(verdict(results('passed', 'passed'), { hits: 1, blocked: [] }), 'missed');
  assert.equal(verdict(results('failed', 'passed'), { hits: 1, blocked: [] }), 'caught');
  assert.equal(verdict(results('passed', 'passed'), { hits: 0, blocked: [] }), 'not judged');
  assert.equal(verdict(results('passed', 'failed'), locked, needWrites), 'not judged');
  assert.equal(verdict(results('failed', 'failed'), locked, needWrites), 'caught');

  const caught = judge(item, results('failed', 'passed'), { hits: 1, blocked: [] });
  assert.equal(dropUnstable([caught], ['reads'])[0].verdict, 'not judged');
  const missed = judge(item, results('passed', 'passed'), { hits: 1, blocked: [] });
  assert.equal(summarise([caught, missed]).score, 50);
  assert.deepEqual(summarise([caught, missed]).tests, [
    { id: 'writes', noticed: 0, met: 2 },
    { id: 'reads', noticed: 1, met: 2 },
  ]);
  assert.equal(summarise([]).score, null, 'no judged break means no score, not 100%');
});

// A stand-in for Jest with one good and one weak test, so the whole command runs without packages.
const FAKE_JEST = `
const { writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const only = args.includes('-t') ? new RegExp(args[args.indexOf('-t') + 1]) : /./;
const items = async () => (await fetch(process.env.API_URL + '/items')).json();
const tests = {
  'good checks the price': async () => (await items()).items[0].price === 25,
  'weak only sends a request': async () => { await fetch(process.env.API_URL + '/items'); return true; },
};
(async () => {
  const assertionResults = [];
  for (const [fullName, run] of Object.entries(tests)) {
    if (!only.test(fullName)) continue;
    const startAt = Date.now();
    const ok = await run().catch(() => false);
    assertionResults.push({ fullName, startAt, status: ok ? 'passed' : 'failed' });
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const file = args.find((arg) => arg.startsWith('--outputFile=')).slice(13);
  writeFileSync(file, JSON.stringify({ testResults: [{ name: process.cwd() + '/shop.test.ts', assertionResults }] }));
})();`;

function project() {
  const dir = tempDir('prove');
  mkdirSync(join(dir, 'node_modules', 'jest', 'bin'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), '{}');
  writeFileSync(join(dir, 'node_modules', 'jest', 'package.json'), '{"name":"jest"}');
  writeFileSync(join(dir, 'node_modules', 'jest', 'bin', 'jest.js'), FAKE_JEST);
  return dir;
}

/** Not spawnSync: the app of this file must keep answering while the command runs. */
const prove = (cwd, args, env = {}, script = SCRIPT) =>
  new Promise((resolve) => {
    const { BASE_URL, API_URL, ...clean } = process.env;
    const child = spawn(process.execPath, [script, ...args], { cwd, env: { ...clean, ...env } });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    child.on('close', (code) => resolve({ code, out }));
  });

test('the command reports caught breaks, each test and the score', async () => {
  const dir = project();
  writeFileSync(join(dir, '.env'), `API_URL=${origin}\nOTHER_VALUE=keep-me-out\n`);
  const result = await prove(dir, ['--kinds', 'numbers,text', '--min-score', '60']);
  assert.equal(result.code, 1, result.out);
  const report = JSON.parse(readFileSync(join(dir, 'reports', 'prove.json'), 'utf8'));
  assert.deepEqual(report.summary, {
    score: 50,
    caught: 1,
    missed: 1,
    notJudged: 0,
    tests: [
      { id: 'shop.test.ts weak only sends a request', noticed: 0, met: 2 },
      { id: 'shop.test.ts good checks the price', noticed: 1, met: 2 },
    ],
  });
  assert.match(readFileSync(join(dir, 'reports', 'prove.md'), 'utf8'), /Score: 50%/);
  assert.ok(!(result.out + JSON.stringify(report)).includes('keep-me-out'));
});

test('the command refuses an outside host before it runs anything', async () => {
  const result = await prove(project(), [], { BASE_URL: 'https://shop.example.com' });
  assert.equal(result.code, 2);
  assert.match(result.out, /not on this computer, so nothing was run/);
});

test('the command also runs through a linked folder, as with install.sh --link', async () => {
  const dir = project();
  symlinkSync(join(TEMPLATES, 'shared', 'scripts'), join(dir, 'linked'));
  const result = await prove(dir, ['--list'], { API_URL: origin }, join(dir, 'linked', 'prove.mjs'));
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /breaks to try/);
});
