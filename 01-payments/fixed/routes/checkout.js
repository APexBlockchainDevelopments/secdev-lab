// routes/checkout.js - the rest of the shop, kept small. There is no login, so anyone can
// read any order. A real shop needs one.
'use strict';
const express = require('express');
const store = require('../store');

const router = express.Router();

// A customer puts one keyboard in a cart and starts checkout.
// A real shop would also send them to Stripe's payment page.
router.post('/checkout/session', (req, res) => {
  const order = store.createOrder();
  res.status(201).json({
    checkout_session_id: `cs_test_${order.order_id.slice(4)}`,
    order_id: order.order_id,
    amount_cents: order.amount_cents,
    item: order.item,
    status: order.status,
  });
});

router.get('/orders/:id', (req, res) => {
  const order = store.getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'no such order' });
  res.json(order);
});

// Only for the demo: lets the exploit read the server's own totals.
router.get('/_demo/stats', (req, res) => res.json(store.stats()));

module.exports = router;
