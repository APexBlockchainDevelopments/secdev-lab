// routes/webhooks.js
'use strict';
const express = require('express');
const stripe = require('../../lib/stripe-compat');
const store = require('../store');

const router = express.Router();

// This is your Stripe CLI webhook secret for testing your endpoint locally.
const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

function fulfillOrder(event) {
  const orderId = event.data && event.data.object && event.data.object.metadata
    && event.data.object.metadata.order_id;
  if (!orderId) return null;
  return store.markPaid(orderId);        // money moves here
}

router.post('/stripe', (req, res) => {
  let event = req.body;

  // --- Reproduced from Stripe's public Node webhook quickstart. -------------
  // Source: https://docs.stripe.com/webhooks  ("Handle the event" sample) and
  // github.com/stripe-samples/webhook-endpoints. Comments are Stripe's own.
  //
  // Only verify the event if you have an endpoint secret defined.
  // Otherwise use the basic event deserialized with JSON.parse
  if (endpointSecret) {
    // Get the signature sent by Stripe
    const signature = req.headers['stripe-signature'];
    try {
      event = stripe.webhooks.constructEvent(req.body, signature, endpointSecret);
    } catch (err) {
      console.log('Webhook signature verification failed.', err.message);
      return res.sendStatus(400);
    }
  }
  // -------------------------------------------------------------------------

  if (event.type === 'checkout.session.completed') {
    const order = fulfillOrder(event);
    if (order) console.log(`fulfilled ${order.order_id} (${order.amount_cents})`);
  }
  res.json({ received: true });
});

module.exports = router;
