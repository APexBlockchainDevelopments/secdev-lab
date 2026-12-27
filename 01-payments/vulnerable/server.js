// server.js - wires the app together.
'use strict';
const express = require('express');
const mountMiddleware = require('./middleware');
const checkout = require('./routes/checkout');
const webhooks = require('./routes/webhooks');

const app = express();

mountMiddleware(app);                    // express.json() now runs before every route
app.use('/', checkout);
app.use('/webhooks', webhooks);

const PORT = Number(process.env.PORT || 4242);
const server = app.listen(PORT, '127.0.0.1', (err) => {
  if (err) throw err;
  console.log(`payments-api (vulnerable) listening on http://127.0.0.1:${server.address().port}`);
});
