const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-test-'));
process.env.CAMPUS_DB = path.join(dir, 'db.json');
process.env.CAMPUS_ADMIN_USER = 'tester';
process.env.CAMPUS_ADMIN_PASSWORD = require('node:crypto').randomBytes(24).toString('hex');
const app = require('./server');
let server, base;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
beforeEach(() => {
  fs.writeFileSync(process.env.CAMPUS_DB, JSON.stringify({events: [], registrations: []}));
});
after(() => {
  server?.close();
  fs.rmSync(dir, {recursive: true, force: true});
});

async function request(route, method = 'GET', body, token = '') {
  const response = await fetch(base + route, {
    method, headers: {'Content-Type': 'application/json', 'x-admin-token': token},
    body: JSON.stringify(body)
  });
  return {status: response.status, data: await response.json()};
}

async function login() {
  const result = await request('/admin/login', 'POST', {
    username: 'tester', password: process.env.CAMPUS_ADMIN_PASSWORD
  });
  assert.equal(result.status, 200);
  return result.data.token;
}

test('logging out one session leaves the other active', async () => {
  const first = await login(), second = await login();
  assert.notEqual(first, second);
  assert.equal((await request('/admin/logout', 'POST', {}, first)).status, 200);
  assert.equal((await request('/admin/registrations', 'GET', undefined, first)).status, 401);
  assert.equal((await request('/admin/registrations', 'GET', undefined, second)).status, 200);
});

const event = {name: 'Robotics', category: 'Tech', date: '2028-02-29',
  time: '10:00 AM', venue: 'Hall A', description: 'Bring a robot'};

test('invalid inputs do not mutate the event list', async () => {
  const token = await login();
  for (const invalid of [{date: '2027-02-29'}, {time: '25:00'}, {name: ' '}, {featured: 'false'}]) {
    const result = await request('/admin/events', 'POST', {...event, ...invalid}, token);
    assert.equal(result.status, 400);
  }
  assert.deepEqual((await request('/events')).data, []);
  assert.equal((await request('/admin/events', 'POST', event, token)).status, 201);
});

test('same-day agenda uses local time and supports venue search', async () => {
  const token = await login();
  for (const time of ['15:00', '12:00 PM', '12:00 AM', '9:00 AM']) {
    await request('/admin/events', 'POST', {...event, time}, token);
  }
  const result = await request('/events?q=hall&category=tech');
  assert.deepEqual(result.data.map(row => row.time), ['12:00 AM', '9:00 AM', '12:00 PM', '15:00']);
  assert.deepEqual((await request('/events?q=missing')).data, []);
});

const contact = {name: 'Alex', phone: '1234567890', email: 'alex@example.org',
  collegeYear: 'Year 2', eventId: 1};

test('normalize emails only within the same event', async () => {
  const token = await login();
  for (const name of ['First', 'Second']) {
    await request('/admin/events', 'POST', {...event, name}, token);
  }
  const submit = changes => request('/registrations', 'POST', {...contact, ...changes});
  assert.equal((await submit({phone: 'abc'})).status, 400);
  assert.equal((await submit({email: 'invalid'})).status, 400);
  assert.equal((await submit({})).status, 201);
  assert.equal((await submit({email: ' ALEX@example.org '})).status, 409);
  assert.equal((await submit({eventId: 2})).status, 201);
});

test('roster tracks event edits and deletion', async () => {
  const token = await login();
  await request('/admin/events', 'POST', event, token);
  await request('/registrations', 'POST', contact);
  const route = '/admin/events/1';
  const roster = () => request('/admin/registrations?eventId=1', 'GET', undefined, token);
  assert.equal((await request(route, 'PUT', {...event, name: 'Updated'}, token)).status, 200);
  assert.equal((await roster()).data[0].eventName, 'Updated');
  assert.equal((await request(route, 'DELETE', undefined, token)).status, 200);
  assert.deepEqual((await roster()).data, []);
  assert.equal((await request('/events/1')).status, 404);
});


test('no embedded login, no inline JS, no weak admin configuration', async () => {
  const page = await fetch(base.slice(0,-4) + '/');
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('x-powered-by'), null);
  assert.doesNotMatch(await page.text(), /Demo credentials| on\w+=/i);
  const saved = process.env.CAMPUS_ADMIN_PASSWORD;
  try {
    process.env.CAMPUS_ADMIN_PASSWORD = 'short';
    assert.equal((await request('/admin/login', 'POST', {})).status, 503);
  } finally { process.env.CAMPUS_ADMIN_PASSWORD = saved; }
});

test('repeated sign-in attempts are limited', async () => {
  let result;
  for (let i = 0; i < 16; i++) result = await request('/admin/login', 'POST', {});
  assert.equal(result.status, 429);
});

test('nested links load the campus landing page', async () => {
  const response = await fetch(new URL('/clubs/events', base));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(await response.text(), /<title>CampusConnect/);
});
