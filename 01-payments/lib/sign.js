// Signs a webhook body the way Stripe does: https://docs.stripe.com/webhooks/signature
'use strict';
const crypto = require('node:crypto');

module.exports = function sign(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${v1}`;
};
