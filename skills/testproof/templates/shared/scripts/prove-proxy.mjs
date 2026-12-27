/**
 * The local proxy behind `prove.mjs`. The tests talk to it instead of the app, so it can record the
 * traffic, break one thing at a time, and stop writes while something is broken.
 * No dependencies. It only contacts the origins it is started with.
 */
import http from 'node:http';
import https from 'node:https';

const CLICK_PATH = '/__testproof/click';
const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const REWRITABLE = /html|json|javascript/;

// Values that identify a record or steer the app. Changing them would break the app instead of its content.
const STRUCTURAL_KEY =
  /^(_?id|uuid|guid|key|slug|type|kind|role|status|state|code|currency|locale|lang|email|username|page|limit|offset|version)$|(_id|Id|_at|At|Url|_url|_key|Key)$|token|secret|session|date|time|href|src|url|image|icon|path|cursor/;
const STRUCTURAL_TEXT = /^\s*$|^https?:|^\/|^\d{4}-\d\d-\d\d|^[\w.+-]+@[\w-]+\.|^[0-9a-f-]{32,}$|^\S{25,}$/i;
const NUMERIC_TEXT = /^\d+(\.\d+)?$/;

const ID_KEY = /^(_?id|uuid|guid)$|(_ids?|Ids?)$/;
// A digit or a capital letter is required, so a plain word such as 'users' never becomes an id.
const ID_VALUE = /^(?=.*[\dA-Z])[\w-]{6,}$/;

/**
 * '/users/42' and '/users/43' are the same endpoint: '/users/:id'.
 * `ids` holds the ids the app has sent so far. Short random ids ('a3TVorGeGe') cannot be told from words by shape.
 */
export function pathPattern(path, ids = new Set()) {
  return path
    .split('/')
    .map((part) =>
      ids.has(part) || /^\d+$|^[0-9a-f]{8}-[0-9a-f-]{27}$|^[0-9a-f]{12,}$|\d{4,}|%40|@/i.test(part)
        ? ':id'
        : part,
    )
    .join('/');
}

/** Adds every id in the JSON text to `ids`. */
export function learnIds(text, ids) {
  const visit = (value, key) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
    } else if (value && typeof value === 'object') {
      for (const [name, item] of Object.entries(value)) visit(item, name);
    } else if (typeof value === 'string' && ID_KEY.test(key) && ID_VALUE.test(value)) ids.add(value);
  };
  try {
    visit(JSON.parse(text), '');
  } catch {
    // Not JSON after all: nothing to learn.
  }
}

function mapValues(value, change, key = '') {
  if (Array.isArray(value)) return value.map((item) => mapValues(item, change, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, mapValues(item, change, name)]),
    );
  }
  return STRUCTURAL_KEY.test(key) ? value : change(value);
}

function emptyLists(value) {
  if (Array.isArray(value)) return [];
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, emptyLists(item)]));
}

/** Breaks that change a JSON answer. Each returns new data and leaves its input alone. */
export const CHANGES = {
  numbers: (data) =>
    mapValues(data, (value) => {
      if (typeof value === 'number') return value + 1;
      if (typeof value !== 'string' || !NUMERIC_TEXT.test(value)) return value;
      return (Number(value) + 1).toFixed(value.split('.')[1]?.length ?? 0);
    }),
  text: (data) =>
    mapValues(data, (value) =>
      typeof value !== 'string' || STRUCTURAL_TEXT.test(value) || NUMERIC_TEXT.test(value)
        ? value
        : [...value].reverse().join(''),
    ),
  empty: emptyLists,
};

/** The changed JSON text, or null when this break would change nothing. */
export function changeJson(text, kind) {
  try {
    const data = JSON.parse(text);
    const changed = JSON.stringify(CHANGES[kind](data));
    return changed === JSON.stringify(data) ? null : changed;
  } catch {
    return null;
  }
}

/** Reports every button click, and swallows clicks on the button that is broken. Runs inside the page. */
function clickProbe(clickPath, dead) {
  // The page does not know the ids of the app, so ':id' stands for any part with a digit or a capital letter.
  const isDeadPath = (path) => {
    const parts = path.split('/');
    const wanted = dead.path.split('/');
    return (
      parts.length === wanted.length &&
      wanted.every((part, i) => part === parts[i] || (part === ':id' && /[\dA-Z@]/.test(parts[i])))
    );
  };
  window.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest?.('button,[role=button],input[type=submit],input[type=button]');
      if (!button) return;
      const label = button.getAttribute('aria-label') || button.innerText || button.value || '';
      const click = {
        path: location.pathname,
        name: label.trim().replace(/\s+/g, ' ').replace(/\d+/g, '#').slice(0, 60),
      };
      const isDead = dead && dead.name === click.name && isDeadPath(click.path);
      if (isDead) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      void fetch(clickPath, { method: 'POST', keepalive: true, body: JSON.stringify({ ...click, isDead }) });
    },
    true,
  );
}

/**
 * Sends the calls of the page to the proxies. An address that the app puts together while it runs, e.g. from a
 * fixed port, is not in the text that the proxy rewrites. Runs inside the page.
 */
function routeCalls(routes) {
  const local = (address) => {
    if (!URL.canParse(address, location.href)) return address;
    const { origin, href } = new URL(address, location.href);
    return routes[origin] ? routes[origin] + href.slice(origin.length) : address;
  };
  const realFetch = window.fetch;
  window.fetch = async (input, init) => {
    if (!(input instanceof Request)) return realFetch.call(window, local(input), init);
    const address = local(input.url);
    if (address === input.url) return realFetch.call(window, input, init);
    // Read first: a body that is still a stream cannot be sent on over HTTP/1.1.
    const body = ['GET', 'HEAD'].includes(input.method) ? undefined : await input.arrayBuffer();
    const { method, headers, credentials, cache, redirect, signal, keepalive } = input;
    const copy = { method, headers, body, credentials, cache, redirect, signal, keepalive };
    return realFetch.call(window, address, { ...copy, ...init });
  };
  const realOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function open(method, address, ...rest) {
    return realOpen.call(this, method, local(address), ...rest);
  };
}

function withProbe(html, dead, routes) {
  const deadJson = JSON.stringify(dead ?? null).replace(/</g, '\\u003c');
  const calls = `(${routeCalls})(${JSON.stringify(routes)});`;
  const script = `<script>${calls}(${clickProbe})(${JSON.stringify(CLICK_PATH)}, ${deadJson})</script>`;
  // Before everything else, so no script of the app can register a click handler first.
  const page = html.replace(/\sintegrity=("[^"]*"|'[^']*')/gi, '');
  return /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, (tag) => tag + script) : script + page;
}

/** GraphQL sends reads as POST. Anything not clearly a read counts as a write. */
function describeRequest(method, path, body, ids) {
  const pattern = pathPattern(path, ids);
  if (method === 'POST' && /graphql/i.test(path)) {
    try {
      const { query, operationName } = JSON.parse(body.toString());
      const isRead = typeof query === 'string' && !/\b(mutation|subscription)\b/.test(query);
      const name = operationName ?? query?.match(/\b(?:query|mutation)\s+(\w+)/)?.[1] ?? '';
      return { method, path: `${pattern} ${name}`.trim(), isWrite: !isRead };
    } catch {
      return { method, path: pattern, isWrite: true };
    }
  }
  return { method, path: pattern, isWrite: !READ_METHODS.includes(method) };
}

const readBody = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};

const localCookie = (cookie) => {
  const kept = cookie.replace(/;\s*domain=[^;]*/i, '');
  if (/^__(Host|Secure)-/.test(kept)) return kept;
  return kept.replace(/;\s*secure/i, '').replace(/samesite=none/i, 'SameSite=Lax');
};

/**
 * Starts one proxy per origin.
 * `state.active` is the current break, `state.log` the recorded traffic, `state.hits` how often the break took
 * effect, and `state.blocked` the writes that were stopped.
 */
export async function startProxies(origins, { canWrite = () => false } = {}) {
  const state = { active: null, log: [], hits: 0, blocked: [] };
  const servers = [];
  // Kept for the whole session: a break run asks for ids that an earlier run saw.
  const ids = new Set();
  const toProxy = new Map();

  const swap = (text, pairs) => {
    let result = text;
    for (const [from, to] of pairs) {
      // The lookahead keeps http://localhost:30 from matching inside http://localhost:3000.
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result.replace(new RegExp(`${escaped}(?![\\w.:-])`, 'g'), to);
      const slashes = escaped.replaceAll('/', '\\\\/');
      result = result.replace(new RegExp(`${slashes}(?![\\w.:-])`, 'g'), to.replaceAll('/', '\\/'));
    }
    return result;
  };
  const toLocal = (text) => swap(text, toProxy);
  const toRemote = (text) => swap(text, new Map([...toProxy].map(([app, proxy]) => [proxy, app])));

  async function handle(origin, req, res) {
    const time = Date.now();
    const body = await readBody(req);
    const active = state.active;

    if (req.url === CLICK_PATH) {
      const { path, name, isDead } = JSON.parse(body.toString());
      state.log.push({ time, origin, method: 'CLICK', path: pathPattern(path, ids), name });
      if (isDead) state.hits++;
      return res.writeHead(204).end();
    }

    const url = new URL(origin + req.url);
    const endpoint = describeRequest(req.method, url.pathname, body, ids);
    const isTarget =
      active?.origin === origin && active.method === endpoint.method && active.path === endpoint.path;
    const answer = (status, type, content) => {
      const cors = req.headers.origin
        ? { 'access-control-allow-origin': req.headers.origin, 'access-control-allow-credentials': 'true' }
        : {};
      res.writeHead(status, { ...cors, ...(type && { 'content-type': type }) }).end(content);
    };

    // These two never reach the app.
    if (isTarget && active.kind === 'error') {
      state.hits++;
      return answer(500, 'application/json', '{"error":"Broken on purpose by TestProof"}');
    }
    if (isTarget && active.kind === 'lost-write') {
      state.hits++;
      return answer(active.sample.status, active.sample.type, active.sample.body);
    }
    const isLocked = endpoint.isWrite && !canWrite(url.pathname);
    if (active && isLocked) {
      state.blocked.push(`${req.method} ${url.pathname}`);
      return answer(503, 'application/json', '{"error":"Write blocked by TestProof"}');
    }

    const headers = { ...req.headers, host: url.host, 'accept-encoding': 'identity' };
    for (const name of ['connection', 'if-none-match', 'if-modified-since', 'transfer-encoding'])
      delete headers[name];
    for (const name of ['origin', 'referer']) if (headers[name]) headers[name] = toRemote(headers[name]);
    if (body.length > 0) headers['content-length'] = String(body.length);

    const upstream = await new Promise((resolve, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      client
        .request(url, { method: req.method, headers, agent: false }, resolve)
        .on('error', reject)
        .end(body);
    });

    const type = upstream.headers['content-type'] ?? '';
    const outgoing = { ...upstream.headers };
    for (const name of ['connection', 'keep-alive', 'transfer-encoding']) delete outgoing[name];
    if (outgoing['set-cookie']) outgoing['set-cookie'] = outgoing['set-cookie'].map(localCookie);
    for (const name of ['location', 'access-control-allow-origin']) {
      if (outgoing[name]) outgoing[name] = toLocal(outgoing[name]);
    }

    const record = { time, origin, ...endpoint, isLocked, status: upstream.statusCode, type };
    if (req.method === 'HEAD' || upstream.headers['content-encoding'] || (type && !REWRITABLE.test(type))) {
      state.log.push(record);
      res.writeHead(upstream.statusCode, outgoing);
      return upstream.pipe(res);
    }

    const original = await readBody(upstream);
    // Without a text type the bytes stay untouched.
    let content = type ? toLocal(original.toString()) : original;
    if (type.includes('json')) {
      record.body = content;
      learnIds(content, ids);
      // The first request for a record may be the one that shows its id.
      record.path = describeRequest(req.method, url.pathname, body, ids).path;
    }
    record.setsCookie = 'set-cookie' in upstream.headers;
    state.log.push(record);

    if (type.includes('html')) {
      content = withProbe(
        content,
        active?.kind === 'dead-button' && active.origin === origin ? active : null,
        Object.fromEntries(toProxy),
      );
      delete outgoing['content-security-policy'];
      delete outgoing['content-security-policy-report-only'];
    }
    if (isTarget && active.kind in CHANGES && upstream.statusCode < 300) {
      const changed = changeJson(content, active.kind);
      if (changed !== null) {
        content = changed;
        state.hits++;
      }
    }
    if (content.length > 0) outgoing['content-length'] = String(Buffer.byteLength(content));
    res.writeHead(upstream.statusCode, outgoing).end(content);
  }

  for (const origin of origins) {
    const server = http.createServer((req, res) => {
      handle(origin, req, res).catch((error) => {
        if (res.headersSent) return res.destroy();
        res
          .writeHead(502, { 'content-type': 'text/plain' })
          .end(`TestProof could not reach ${origin}: ${error.message}`);
      });
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, 'localhost', resolve);
    });
    servers.push(server);
    toProxy.set(origin, `http://localhost:${server.address().port}`);
  }

  return {
    state,
    urlFor: (origin) => toProxy.get(origin),
    /** Starts a new recording with `active` as the only break (null: nothing is broken). */
    reset(active = null) {
      Object.assign(state, { active, log: [], hits: 0, blocked: [] });
    },
    close() {
      for (const server of servers) {
        server.closeAllConnections();
        server.close();
      }
    },
  };
}
