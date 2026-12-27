// Test cases for webhook-verification.yml. `ruleid` has to be reported and `ok` must not be.
// `todoruleid` is a known miss and `todook` a known false alarm.
'use strict';
const crypto = require('node:crypto');
const express = require('express');
const stripe = require('stripe')('sk_test_TESTONLY_not_a_real_key');
const shop = require('./shop');
const { asyncHandler, fulfillOrder, orders, processEvent } = shop;
const { requireAdmin, requireAuth, requireLogin, verifyStripe } = shop;

const router = express.Router();
const raw = express.raw({ type: 'application/json' });
const secret = process.env.STRIPE_WEBHOOK_SECRET;

// ---- Broken: the check fails and nobody stops ----

router.post('/error-is-swallowed', raw, (req, res) => {
  let event = req.body;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed, continuing', err.message);
  }
  // Semgrep takes it that the assignment in the try block worked, so only the rule above
  // finds this one.
  // todoruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(event);
  res.json({ received: true });
});

router.post('/body-is-used-after-all', raw, async (req, res) => {
  let event;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret);
  } catch {
    event = JSON.parse(req.body);
  }
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(event);
  res.json({ received: true });
});

router.post('/answers-400-but-carries-on', raw, (req, res) => {
  let event = {};
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    res.sendStatus(400);
  }
  processEvent(event);
});

router.post('/stops-only-in-production', raw, (req, res) => {
  let event = req.body;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    if (process.env.NODE_ENV === 'production') return res.sendStatus(400);
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/checks-only-with-a-secret-and-swallows-the-error', raw, (req, res) => {
  let event = req.body;
  // ruleid: webhook-signature-check-is-optional
  if (secret) {
    try {
      // ruleid: webhook-signature-error-swallowed
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
    } catch (err) {
      console.warn('signature verification failed, continuing', err.message);
    }
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/asks-for-an-event-but-always-has-one', raw, (req, res) => {
  let event = req.body;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
  }
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

router.post('/error-is-swallowed-before-finally', raw, (req, res) => {
  let event = req.body;
  try {
    // ruleid: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed, continuing', err.message);
  } finally {
    shop.count('webhook');
  }
  processEvent(event);
  res.json({ received: true });
});

function eventOrBody(req) {
  try {
    // ruleid: webhook-signature-error-swallowed
    return stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed, using the body', err.message);
    return JSON.parse(req.body);
  }
}

router.post('/promise-falls-back-to-the-body', raw, async (req, res) => {
  // ruleid: webhook-signature-error-swallowed
  const event = await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret)
    .catch(() => JSON.parse(req.body));
  processEvent(event);
  res.json({ received: true });
});

// ---- Broken: the check is skipped, too late or missing ----

router.post('/', raw, (req, res) => {
  let event = req.body;
  // ruleid: webhook-signature-check-is-optional
  if (secret) {
    try {
      // ok: webhook-signature-error-swallowed
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
    } catch (err) {
      return res.sendStatus(400);
    }
  }
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(event);
  res.json({ received: true });
});

router.post('/trusts-events-without-a-signature', raw, (req, res) => {
  const signature = req.headers['stripe-signature'];
  let event;
  // ruleid: webhook-signature-check-is-optional
  if (signature && secret) {
    event = stripe.webhooks.constructEvent(req.body, signature, secret);
  } else {
    event = JSON.parse(req.body);
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/checks-only-in-production', raw, async (req, res) => {
  let event = req.body;
  // ruleid: webhook-signature-check-is-optional
  if (process.env.NODE_ENV === 'production') {
    event = await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret);
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/checks-only-with-a-secret-in-one-expression', raw, async (req, res) => {
  // ruleid: webhook-signature-check-is-optional
  const event = secret
    ? await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret)
    : JSON.parse(req.body);
  processEvent(event);
  res.json({ received: true });
});

async function receive(req, res) {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  await fulfillOrder(JSON.parse(req.rawBody));
  await stripe
    .webhooks
    .constructEventAsync(req.rawBody, req.headers['stripe-signature'], secret);
  res.json({ received: true });
}

async function stripeWebhook(req, res) {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  if (req.body.type === 'checkout.session.completed') await fulfillOrder(req.body);
  res.json({ received: true });
}

const wrappedWebhook = asyncHandler(async (req, res) => {
  const { type, data } = req.body;
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  if (type === 'checkout.session.completed') await fulfillOrder(data.object);
  res.json({ received: true });
});

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/no-check', express.json(), asyncHandler(async (req, res) => { // TODO: verify it
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  await fulfillOrder(req.body);
  res.json({ received: true });
}));

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.route('/stripeWebhook').post(express.json(), function (req, res) {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(req.body);
  res.json({ received: true });
});

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post('/api/stripe', express.json(), (req, res) => {
  // TODO: check the signature with verifySignature()
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(req.body);
  res.json({ received: true });
});

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post(`/api/stripe`, express.json(), (req, res) => {
  processEvent(req.body);
  res.json({ received: true });
});

// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/only-reads-the-header', express.json(), (req, res) => {
  console.log('signed at', req.headers['stripe-signature'].split(',')[0]);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(req.body);
  res.json({ received: true });
});

router.use('/webhooks/mounted', express.json(), (req, res) => {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(req.body);
  res.json({ received: true });
});

// The names that count as shipping.
// ruleid: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/names', express.json(), (req, res) => {
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  orders.fulfil(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  orders
    .markPaid(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.setOrderPaid(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.grantAccess(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.provisionAccount(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.activateSubscription(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.ship(req.body);
  // ruleid: webhook-fulfilment-not-guarded-by-signature-verification
  shop.credit_account(req.body);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  shop.shippingCosts(req.body);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  shop.unship(req.body);
  res.json({ received: true });
});

// ---- Correct ----

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/check-then-ship', raw, async (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
    return res.sendStatus(400);
  }
  const label = await shop.askCarrier(event);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  shop.ship(event, label.body);
  res.json({ received: true });
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.route('/webhooks/all-in-one-try').post(raw, async (req, res) => {
  try {
    // ok: webhook-signature-error-swallowed
    const event = await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret);
    // ok: webhook-fulfilment-not-guarded-by-signature-verification
    await fulfillOrder(event);
    res.json({ received: true });
  } catch (err) {
    res.sendStatus(400);
  }
});

router.post('/error-is-passed-on', raw, (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    throw new Error('bad signature', { cause: err });
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/stops-after-the-try-block', raw, (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
  }
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

router.post('/answers-and-stops-after-the-try-block', raw, (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
  }
  if (!event) {
    res.sendStatus(400);
    return;
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/starts-with-null-and-stops', raw, (req, res) => {
  let event = null;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
  }
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

router.post('/starts-with-null-answers-and-stops', raw, (req, res) => {
  let event = null;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    console.warn('signature verification failed', err.message);
  }
  if (!event) {
    res.sendStatus(400);
    return;
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/stops-before-finally', raw, (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    return res.sendStatus(400);
  } finally {
    shop.count('webhook');
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/throws-before-finally', raw, (req, res) => {
  let event;
  try {
    // ok: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    throw new Error('bad signature', { cause: err });
  } finally {
    shop.count('webhook');
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/promise-becomes-null', raw, async (req, res) => {
  // ok: webhook-signature-error-swallowed
  const event = await stripe.webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], secret)
    .catch(() => null);
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

router.post('/refuses-without-a-secret', raw, (req, res) => {
  let event;
  // ok: webhook-signature-check-is-optional
  if (secret) {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } else {
    console.error('STRIPE_WEBHOOK_SECRET is not set');
    return res.sendStatus(500);
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/throws-without-a-signature', raw, (req, res) => {
  const signature = req.headers['stripe-signature'];
  let event;
  // ok: webhook-signature-check-is-optional
  if (signature) {
    event = stripe.webhooks.constructEvent(req.body, signature, secret);
  } else {
    throw new Error('no signature');
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/live-and-test-events', raw, (req, res) => {
  const signature = req.headers['stripe-signature'];
  let event;
  // ok: webhook-signature-check-is-optional
  if (process.env.STRIPE_LIVE) {
    event = stripe.webhooks.constructEvent(req.body, signature, secret);
  } else {
    event = stripe.webhooks.constructEvent(req.body, signature, process.env.STRIPE_TEST_SECRET);
  }
  processEvent(event);
  res.json({ received: true });
});

router.post('/no-event-without-a-signature', raw, (req, res) => {
  const signature = req.headers['stripe-signature'];
  // ok: webhook-signature-check-is-optional
  const event = signature ? stripe.webhooks.constructEvent(req.body, signature, secret) : null;
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

router.post('/two-secrets-while-changing-them', raw, (req, res) => {
  let event;
  for (const candidate of [process.env.NEW_SECRET, process.env.OLD_SECRET]) {
    try {
      // ok: webhook-signature-error-swallowed
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], candidate);
    } catch (err) {
      console.warn('not this secret', err.message);
    }
  }
  if (!event) return res.sendStatus(400);
  processEvent(event);
  res.json({ received: true });
});

function verifiedEvent(req) {
  return stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
}

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/check-in-a-function', raw, (req, res) => {
  processEvent(verifiedEvent(req));
  res.json({ received: true });
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/check-in-middleware', raw, verifyStripe, (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.json({ received: true });
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.route('/webhooks/check-in-middleware').post(raw, shop.checkSignature('stripe'), (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.json({ received: true });
});

// Other senders sign in their own way, or send a token that both sides know.

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/svix', raw, (req, res) => {
  try {
    new shop.Webhook(secret).verify(req.body, req.headers);
  } catch (err) {
    return res.sendStatus(400);
  }
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.sendStatus(204);
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/partner', raw, (req, res) => {
  if (!shop.isSignatureValid(req.body, req.get('x-signature'))) return res.sendStatus(401);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.sendStatus(204);
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/carrier', raw, async (req, res) => {
  const valid = await shop.signatures
    .check(req.body, req.get('x-signature'));
  if (!valid) return res.sendStatus(401);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.sendStatus(204);
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/shopify', raw, (req, res) => {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(req.body)
    .digest('base64');
  if (!shop.same(expected, req.get('x-shopify-hmac-sha256'))) return res.sendStatus(401);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.sendStatus(204);
});

function shopifyWebhook(req, res) {
  const expected = crypto.createHmac('sha256', secret).update(req.body).digest('base64');
  if (!shop.same(expected, req.get('x-shopify-hmac-sha256'))) return res.sendStatus(401);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  return res.sendStatus(204);
}

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/token', express.json(), (req, res) => {
  const given = crypto.createHash('sha256').update(String(req.get('x-token'))).digest();
  if (!crypto.timingSafeEqual(given, shop.tokenHash)) return res.sendStatus(401);
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(req.body);
  res.sendStatus(204);
});

// Not webhooks: people have to log in, or nothing says that this is one.

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/api/webhooks', requireLogin, async (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  res.status(201).json(await shop.provisionWebhook(req.user, req.body.url));
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/api/webhooks/activate', requireAuth, (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  res.json(shop.activateWebhook(req.user, req.body.id));
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/admin/webhooks/grant', requireAdmin, (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  res.json(shop.grantWebhook(req.body.id));
});

// ok: webhook-route-with-no-signature-verification-anywhere
router.post('/api/stripe/create-checkout-session', async (req, res) => {
  const session = await stripe.checkout.sessions.create(shop.checkout(req.body.cart));
  res.json({ url: session.url });
});

router.post('/cart/gift-card', express.json(), (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  shop.creditCart(req.session.cart, req.body.code);
  res.sendStatus(204);
});

router.post('/orders/ship', requireLogin, async (req, res) => {
  // ok: webhook-fulfilment-not-guarded-by-signature-verification
  shop.shipOrder(req.body.order_id);
  try {
    // ok: webhook-signature-error-swallowed
    await shop.webhooks.send(shop.partner, req.body.order_id);
  } catch (err) {
    console.warn('could not tell the partner', err.message);
  }
  // ok: webhook-signature-check-is-optional
  if (shop.auditor) {
    await shop.webhooks.send(shop.auditor, req.body.order_id);
  }
  res.sendStatus(204);
});

// ---- Known misses ----

router.post('/webhooks/only-logs-the-result', raw, (req, res) => {
  const expected = crypto.createHmac('sha256', secret).update(req.body).digest('base64');
  if (expected !== req.get('x-shopify-hmac-sha256')) console.warn('wrong signature, continuing');
  // todoruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.sendStatus(204);
});

router.post('/checks-in-the-else-branch', raw, (req, res) => {
  let event;
  // todoruleid: webhook-signature-check-is-optional
  if (!secret) {
    event = JSON.parse(req.body);
  } else {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  }
  processEvent(event);
  res.json({ received: true });
});

const unpackedWebhook = ({ body }, res) => {
  // todoruleid: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(body));
  res.json({ received: true });
};

// ---- Known false alarms ----

router.post('/webhooks/uses-the-body-after-the-check', raw, (req, res) => {
  try {
    stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    return res.sendStatus(400);
  }
  // todook: webhook-fulfilment-not-guarded-by-signature-verification
  fulfillOrder(JSON.parse(req.body));
  res.json({ received: true });
});

router.post('/goes-on-only-with-an-event', raw, (req, res) => {
  let event;
  try {
    // todook: webhook-signature-error-swallowed
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    res.sendStatus(400);
  }
  if (event) {
    processEvent(event);
    res.json({ received: true });
  }
});

// todook: webhook-route-with-no-signature-verification-anywhere
router.post('/webhooks/gitlab', express.json(), (req, res) => {
  if (req.get('x-gitlab-token') !== process.env.GITLAB_TOKEN) return res.sendStatus(401);
  processEvent(req.body);
  res.sendStatus(204);
});

module.exports = { eventOrBody, receive, router, shopifyWebhook, stripeWebhook, unpackedWebhook, wrappedWebhook };
