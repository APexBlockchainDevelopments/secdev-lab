// The tests talk to real servers over HTTP and look only at what they do, never at whether
// the code contains a call to constructEvent. Both servers contain one.
'use strict';
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { start, SECRET } = require('../lib/start');
const { attack, paidEvent, post, getJson } = require('../exploit');
const sign = require('../lib/sign');

const MINUTE = 60;
const now = () => Math.floor(Date.now() / 1000);

const newOrder = async (url) => (await (await post(`${url}/checkout/session`, '{}')).json()).order_id;
const statusOf = async (url, id) => (await getJson(`${url}/orders/${id}`)).status;
const deliver = (url, body, signature) =>
  post(`${url}/webhooks/stripe`, body, signature ? { 'stripe-signature': signature } : {});
const logged = (server, status) =>
  server.log.split(` POST /webhooks/stripe ${status} `).length - 1;

describe('vulnerable server', () => {
  let server;
  beforeEach(async () => { server = await start('vulnerable', { secret: SECRET }); });
  afterEach(() => server.stop());

  it('ships $40,000 of orders on 200 forged events, without one error in the log', async () => {
    assert.deepEqual(await attack(server.url),
      { probe: 200, count: 200, refused: 0, paid: 200, revenue_cents: 40_000_00 });
    await server.stop();
    assert.equal(logged(server, 200), 201);
  });

  it("can't verify Stripe's own events either, because the body is already parsed", async () => {
    const body = paidEvent(await newOrder(server.url));
    await deliver(server.url, body, sign(body, SECRET));
    await server.stop();
    assert.match(server.log, /verification failed, continuing.*parsed JavaScript object/s);
  });

  it('starts without a webhook secret, and then checks nothing at all', async () => {
    const open = await start('vulnerable');
    const id = await newOrder(open.url);
    await deliver(open.url, paidEvent(id));
    const status = await statusOf(open.url, id);
    await open.stop();
    assert.equal(status, 'paid');
    assert.doesNotMatch(open.log, /verification failed/);
  });
});

describe('fixed server', () => {
  let server;
  before(async () => { server = await start('fixed', { secret: SECRET }); });
  after(() => server.stop());

  it('refuses all 200 forged events, and the log shows it', async () => {
    const attacked = await start('fixed', { secret: SECRET });
    const result = await attack(attacked.url);
    await attacked.stop();
    assert.deepEqual(result, { probe: 400, count: 200, refused: 200, paid: 0, revenue_cents: 0 });
    assert.equal(logged(attacked, 400), 201);
  });

  const badSignatures = {
    'no signature': () => undefined,
    'junk': () => 'banana',
    'another secret': (body) => sign(body, 'whsec_TESTONLY_someone_elses'),
    'an empty secret': (body) => sign(body, ''),
    'a signature for another event': () => sign(paidEvent('ord_4101'), SECRET),
    'a signature from 10 minutes ago': (body) => sign(body, SECRET, now() - 10 * MINUTE),
  };
  for (const [name, signature] of Object.entries(badSignatures)) {
    it(`refuses an event with ${name}`, async () => {
      const id = await newOrder(server.url);
      const body = paidEvent(id);
      const answer = await deliver(server.url, body, signature(body));
      assert.deepEqual([answer.status, await answer.text()], [400, 'Bad Request']);   // and no reason
      assert.equal(await statusOf(server.url, id), 'pending');
    });
  }

  const unreadable = {
    'too big': ['x'.repeat(1_100_000), {}, 413],
    'in an unknown encoding': ['{}', { 'content-encoding': 'foo' }, 415],
    'not the gzip it claims to be': ['junk', { 'content-encoding': 'gzip' }, 400],
  };
  for (const [name, [body, headers, status]] of Object.entries(unreadable)) {
    it(`refuses a body that is ${name}, and says nothing about the server`, async () => {
      const answer = await post(`${server.url}/webhooks/stripe`, body, headers);
      assert.equal(answer.status, status);
      assert.match(await answer.text(), /^[A-Z][A-Za-z ]+$/);   // "Bad Request", and no stack trace
    });
  }

  it('leaves the order alone on a genuine event about something else', async () => {
    const id = await newOrder(server.url);
    const refund = paidEvent(id).replace('checkout.session.completed', 'charge.refunded');
    assert.equal((await deliver(server.url, refund, sign(refund, SECRET))).status, 200);
    assert.equal(await statusOf(server.url, id), 'pending');
  });

  it('ships the order on a genuine event, and only once', async () => {
    const id = await newOrder(server.url);
    const body = paidEvent(id);
    const first = await deliver(server.url, body, sign(body, SECRET));
    assert.deepEqual([first.status, await first.json()], [200, { received: true }]);
    const shipped = await getJson(`${server.url}/orders/${id}`);
    assert.equal(shipped.status, 'paid');

    const repeat = await deliver(server.url, body, sign(body, SECRET));
    assert.deepEqual([repeat.status, await repeat.json()], [200, { received: true, duplicate: true }]);

    const another = paidEvent(id);   // the same order, another event id
    assert.equal((await deliver(server.url, another, sign(another, SECRET))).status, 200);
    assert.deepEqual(await getJson(`${server.url}/orders/${id}`), shipped);
  });

  it('waits when the money has not arrived yet', async () => {
    const id = await newOrder(server.url);
    const unpaid = paidEvent(id).replace('"payment_status":"paid"', '"payment_status":"unpaid"');
    assert.equal((await deliver(server.url, unpaid, sign(unpaid, SECRET))).status, 200);
    assert.equal(await statusOf(server.url, id), 'pending');

    const arrived = paidEvent(id).replace('session.completed', 'session.async_payment_succeeded');
    assert.equal((await deliver(server.url, arrived, sign(arrived, SECRET))).status, 200);
    assert.equal(await statusOf(server.url, id), 'paid');
  });

  it('asks Stripe to retry when shipping fails, and the retry ships the order', async () => {
    const flaky = await start('fixed', { secret: SECRET, preload: path.join(__dirname, 'fail-once.js') });
    try {
      const id = await newOrder(flaky.url);
      const body = paidEvent(id);
      assert.equal((await deliver(flaky.url, body, sign(body, SECRET))).status, 500);
      assert.equal(await statusOf(flaky.url, id), 'pending');

      const retry = await deliver(flaky.url, body, sign(body, SECRET));
      assert.deepEqual([retry.status, await retry.json()], [200, { received: true }]);
      assert.equal(await statusOf(flaky.url, id), 'paid');
    } finally { await flaky.stop(); }
  });

  it('asks Stripe to retry when the order is not there yet, and the retry ships it', async () => {
    const nextId = `ord_${Number((await newOrder(server.url)).slice('ord_'.length)) + 1}`;
    const body = paidEvent(nextId);
    assert.equal((await deliver(server.url, body, sign(body, SECRET))).status, 500);

    assert.equal(await newOrder(server.url), nextId);
    assert.equal((await deliver(server.url, body, sign(body, SECRET))).status, 200);
    assert.equal(await statusOf(server.url, nextId), 'paid');
  });

  it('takes a genuine event of 900 kB', async () => {
    const id = await newOrder(server.url);
    const body = paidEvent(id).replace('"object":{', `"object":{"padding":"${'x'.repeat(900_000)}",`);
    assert.equal((await deliver(server.url, body, sign(body, SECRET))).status, 200);
    assert.equal(await statusOf(server.url, id), 'paid');
  });

  it('logs why it refused an event, and a payment that names no order', async () => {
    const other = await start('fixed', { secret: SECRET });
    await deliver(other.url, paidEvent('ord_4101'), 'banana');
    const nameless = paidEvent(undefined);
    const answer = await deliver(other.url, nameless, sign(nameless, SECRET));
    await other.stop();
    assert.equal(answer.status, 200);   // a retry wouldn't help
    assert.match(other.log, /Webhook signature verification failed\. \w/);
    assert.match(other.log, /paid, but not for one of our orders: evt_/);
  });

  for (const secret of [undefined, '', '  ']) {
    it(`refuses to start when the webhook secret is ${secret === undefined ? 'missing' : JSON.stringify(secret)}`, async () => {
      const closed = await start('fixed', { secret });
      await closed.stop();
      assert.equal(closed.exitCode, 1);
      assert.match(closed.log, /STRIPE_WEBHOOK_SECRET is not set/);
    });
  }
});
