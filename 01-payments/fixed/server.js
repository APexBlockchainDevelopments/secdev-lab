// server.js - wires the app together. FIXED
'use strict';
const express = require('express');
const { mountObservability, mountBodyParsers } = require('./middleware');
const checkout = require('./routes/checkout');

// A missing secret has to stop the server, not switch the check off.
if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
  console.error('FATAL: STRIPE_WEBHOOK_SECRET is not set, so webhooks cannot be verified.');
  process.exit(1);
}

const app = express();

mountObservability(app);
app.use('/webhooks', require('./routes/webhooks'));   // before express.json() changes the body
mountBodyParsers(app);
app.use('/', checkout);

// A body that can't be read ends up here. By default, Express answers with a stack trace.
app.use((err, req, res, next) => {
  console.error('could not handle the request.', err.message);
  res.sendStatus(err.status || 500);
});

const PORT = Number(process.env.PORT || 4343);
const server = app.listen(PORT, '127.0.0.1', (err) => {
  if (err) throw err;
  console.log(`payments-api (fixed) listening on http://127.0.0.1:${server.address().port}`);
});
