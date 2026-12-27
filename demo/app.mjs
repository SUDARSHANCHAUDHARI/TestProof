/**
 * A tiny shop to try TestProof on: sign in, see products, place an order.
 * Everything is in memory. No dependencies.   node app.mjs [port]
 */
import { randomUUID } from 'node:crypto';
import http from 'node:http';

const PORT = Number(process.argv[2] ?? 4173);
const DEMO_LOGIN = { email: 'demo@example.com', password: 'demo' };

const products = [
  { id: 1, name: 'Desk lamp', price: 25 },
  { id: 2, name: 'Notebook', price: 4 },
  { id: 3, name: 'Coffee mug', price: 9 },
];
const orders = [];
const sessions = new Set();

const page = (title, body, script) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
<main><h1>${title}</h1>${body}<p role="status"></p></main>
<script>
const say = (text) => { document.querySelector('[role=status]').textContent = text; };
const send = (path, data) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const fill = (list, items, text) => {
  document.getElementById(list).replaceChildren(...items.map((item) => Object.assign(document.createElement('li'), { textContent: text(item) })));
};
${script}
</script>
</body>
</html>`;

const loginPage = page(
  'Sign in',
  `<form>
<label>Email <input name="email" type="email"></label>
<label>Password <input name="password" type="password"></label>
<button>Sign in</button>
</form>`,
  `document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const response = await send('/api/login', Object.fromEntries(new FormData(event.target)));
  if (response.ok) location.assign('/');
  else say(response.status === 401 ? 'Wrong email or password' : 'Something went wrong');
});`,
);

const shopPage = page(
  'Shop',
  `<h2 id="p">Products</h2><ul id="products" aria-labelledby="p"></ul>
<form>
<label>Product name <input name="product"></label>
<label>Quantity <input name="quantity" type="number" value="1"></label>
<button>Place order</button>
</form>
<h2 id="o">Orders</h2><ul id="orders" aria-labelledby="o"></ul>
<button id="refresh">Refresh orders</button>`,
  `const load = async (path) => {
  const response = await fetch(path);
  if (!response.ok) { say('Something went wrong'); return []; }
  return response.json();
};
const showOrders = async () => fill('orders', await load('/api/orders'), (order) => order.quantity + ' x ' + order.product + ': $' + order.total);
document.getElementById('refresh').addEventListener('click', showOrders);
document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const response = await send('/api/orders', Object.fromEntries(new FormData(event.target)));
  say(response.ok ? 'Thank you for your order' : response.status === 400 ? 'Unknown product or quantity' : 'Something went wrong');
});
load('/api/products').then((items) => fill('products', items, (item) => item.name + ' $' + item.price));
showOrders();`,
);

const readJson = async (req) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
};

async function handle(req, res) {
  const json = (status, data, headers = {}) =>
    res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(data));
  const html = (text) => res.writeHead(200, { 'content-type': 'text/html' }).end(text);
  const session = req.headers.cookie?.match(/session=([\w-]+)/)?.[1];
  const route = `${req.method} ${req.url}`;

  if (route === 'GET /login') return html(loginPage);
  if (route === 'POST /api/login') {
    const { email, password } = await readJson(req);
    if (email !== DEMO_LOGIN.email || password !== DEMO_LOGIN.password) return json(401, { error: 'Wrong login' });
    const id = randomUUID();
    sessions.add(id);
    return json(200, { ok: true }, { 'set-cookie': `session=${id}; Path=/; HttpOnly` });
  }
  if (!sessions.has(session)) {
    return req.url.startsWith('/api/')
      ? json(401, { error: 'Sign in first' })
      : res.writeHead(302, { location: '/login' }).end();
  }
  if (route === 'GET /') return html(shopPage);
  if (route === 'GET /api/products') return json(200, products);
  if (route === 'GET /api/orders') return json(200, orders);
  if (route === 'POST /api/orders') {
    const body = await readJson(req);
    const product = products.find((item) => item.name === body.product);
    const quantity = Number(body.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1) return json(400, { error: 'Bad order' });
    const order = { id: orders.length + 1, product: product.name, quantity, total: product.price * quantity };
    orders.push(order);
    return json(201, order);
  }
  return json(404, { error: 'Not found' });
}

http
  .createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    });
  })
  .listen(PORT, 'localhost', () => console.info(`Demo shop: http://localhost:${PORT}`));
