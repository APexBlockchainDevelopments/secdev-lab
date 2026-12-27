// Test cases for money-as-float.yml.
'use strict';

function broken(row, order) {
  // ruleid: money-name-bound-to-float-javascript
  const amount = 19.99;
  // ruleid: money-name-bound-to-float-javascript
  const totalCents = row.cents * 1.0825;
  // ruleid: money-name-bound-to-float-javascript
  let subtotal = parseFloat(row.subtotal);
  // ruleid: money-name-bound-to-float-javascript
  const unitPrice = row.cents / 100;
  // ruleid: money-name-bound-to-float-javascript
  order.refund = row.cents / 100;
  // ruleid: money-name-bound-to-float-javascript
  const fee_eur = row.cents / 100;
  // ruleid: money-name-bound-to-float-javascript
  const service_fee = 0.5;
  // ruleid: money-name-bound-to-float-javascript
  const feeWei = row.wei / 3;
  // ruleid: money-name-bound-to-float-javascript
  const payouts = Number(row.payouts);
  // ruleid: money-name-bound-to-float-javascript
  const balanceUSD = Number(row.balance);
  // ruleid: money-name-bound-to-float-javascript
  let total = 1_999.99;
  // ruleid: money-name-bound-to-float-javascript
  total *= 1.0825;
  // ruleid: money-name-bound-to-float-javascript
  total += 0.3;
  // ruleid: money-name-bound-to-float-javascript
  total -= .3;
  // Number() makes a float of a BigInt.
  // ruleid: money-name-bound-to-float-javascript
  order.price = Number(row.wei / 10n ** 14n) / 10_000;
  // Rounds the cents away.
  // ruleid: money-name-bound-to-float-javascript
  const feeEur = Math.round(row.cents / 100);
  return {
    amount, totalCents, subtotal, unitPrice, fee_eur, service_fee, feeWei, payouts, balanceUSD, total, feeEur,
  };
}

function correct(row, dollars, quantity, parts, wei) {
  // ok: money-name-bound-to-float-javascript
  const amountCents = Math.round(dollars * 100);
  // ok: money-name-bound-to-float-javascript
  const BALANCE_CENTS = Number(row.balance_cents);
  // ok: money-name-bound-to-float-javascript
  const feeWei = Number(row.fee_wei);
  // ok: money-name-bound-to-float-javascript
  const totalCents = amountCents * quantity;
  // ok: money-name-bound-to-float-javascript
  const priceWei = BigInt(row.price_wei);
  // ok: money-name-bound-to-float-javascript
  const payoutWei = BigInt(row.payout_wei) / parts;
  // ok: money-name-bound-to-float-javascript
  const subtotalWei = wei * parts / 10_000n;
  // ok: money-name-bound-to-float-javascript
  const refund = 100;
  // Not money.
  // ok: money-name-bound-to-float-javascript
  const totalPages = quantity / 7;
  // ok: money-name-bound-to-float-javascript
  const priceCount = Number(row.count);
  // ok: money-name-bound-to-float-javascript
  const coffee = 0.5;
  // ok: money-name-bound-to-float-javascript
  const COFFEE = 0.5;
  return {
    BALANCE_CENTS, feeWei, totalCents, priceWei, payoutWei, subtotalWei, refund, totalPages, priceCount,
    coffee, COFFEE,
  };
}

// The rules don't know types, so these look like numbers.
function knownFalseAlarm(amountWei, partsWei) {
  // todook: money-name-bound-to-float-javascript
  const feeWei = amountWei / partsWei;
  return feeWei;
}

module.exports = { broken, correct, knownFalseAlarm };
