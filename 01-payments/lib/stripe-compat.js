// The Stripe library that both servers use. The key is a placeholder: checking a webhook's
// signature only needs the endpoint secret, and nothing here ever calls Stripe.
'use strict';
module.exports = require('stripe')('sk_test_TESTONLY_not_a_real_key');
