// Loaded into the fixed server before it starts. The first attempt to mark an order as paid
// fails, the way it would if the database went away for a moment.
'use strict';
const store = require('../fixed/store');

const { markPaid } = store;
store.markPaid = () => {
  store.markPaid = markPaid;
  throw new Error('the database is not answering');
};
