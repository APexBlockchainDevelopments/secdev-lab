// store.js - a tiny order book. It lives in memory, so a restart empties it.
'use strict';

const orders = new Map();
let seq = 4100;

const PRICE_CENTS = 20000;                       // $200.00
const ITEM = 'Aurora 75% mechanical keyboard';

function createOrder() {
  const id = `ord_${++seq}`;
  orders.set(id, {
    order_id: id,
    item: ITEM,
    amount_cents: PRICE_CENTS,
    status: 'pending',                           // pending -> paid
    paid_at: null,
  });
  return orders.get(id);
}

function getOrder(id) {
  return orders.get(id) || null;
}

// The only thing in this app that moves money and ships goods.
function markPaid(orderId) {
  const o = orders.get(orderId);
  if (!o || o.status === 'paid') return o;
  o.status = 'paid';
  o.paid_at = new Date().toISOString();
  return o;
}

function stats() {
  let paid = 0, pending = 0, revenue_cents = 0;
  for (const o of orders.values()) {
    if (o.status === 'paid') { paid++; revenue_cents += o.amount_cents; }
    else pending++;
  }
  return { paid, pending, revenue_cents, price_cents: PRICE_CENTS };
}

module.exports = { createOrder, getOrder, markPaid, stats, PRICE_CENTS, ITEM };
