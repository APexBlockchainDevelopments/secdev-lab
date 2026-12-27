// routes/webhooks.js - FIXED
'use strict';
const express = require('express');
const stripe = require('../../lib/stripe-compat');
const store = require('../store');

const router = express.Router();

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;   // server.js won't start without it

// Stripe can send an event more than once, so remember the ones that are done. A real shop
// keeps this list in its database and updates it in the same transaction as the order.
const done = new Set();

function fulfillOrder(event) {
  const session = event.data.object;
  // Some payments take days to arrive. Stripe reports those as unpaid first, and sends
  // checkout.session.async_payment_succeeded once the money is there.
  if (session.payment_status === 'unpaid') return;

  const orderId = session.metadata?.order_id;
  if (!orderId) {
    // Something else on the same Stripe account was paid for. A retry wouldn't change that.
    console.error('paid, but not for one of our orders:', event.id);
    return;
  }
  const order = store.markPaid(orderId);
  if (!order) throw new Error(`there is no order ${orderId}`);
  console.log(`fulfilled ${order.order_id} (${order.amount_cents})`);
}

// The signature covers the raw bytes, so this route reads them before any JSON parser does.
// The size limit is the one the parser had. Without it, Express stops at 100 kB.
router.post('/stripe', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], endpointSecret);
  } catch (err) {
    // The reason goes into the log and nowhere else. Whoever sent this isn't Stripe.
    console.error('Webhook signature verification failed.', err.message);
    return res.sendStatus(400);
  }

  if (done.has(event.id)) return res.json({ received: true, duplicate: true });

  try {
    if (event.type === 'checkout.session.completed'
        || event.type === 'checkout.session.async_payment_succeeded') fulfillOrder(event);
  } catch (err) {
    // Paid, and not shipped. Anything but a 2xx makes Stripe send the event again later, so
    // the event isn't marked as done until the order is.
    console.error('could not process', event.id, err.message);
    return res.status(500).json({ error: 'could not process the event' });
  }
  done.add(event.id);
  res.json({ received: true });
});

module.exports = router;
