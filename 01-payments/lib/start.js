// Starts one of the two servers as its own process, on a free port. Used by the demo and
// the tests.
'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');

const SECRET = 'whsec_TESTONLY_not_a_real_secret';

// tree: 'vulnerable' or 'fixed'. secret: undefined leaves STRIPE_WEBHOOK_SECRET unset.
async function start(tree, { secret, preload } = {}) {
  const env = { ...process.env, PORT: '0', STRIPE_WEBHOOK_SECRET: secret };
  if (secret === undefined) delete env.STRIPE_WEBHOOK_SECRET;

  const args = [path.join(__dirname, '..', tree, 'server.js')];
  if (preload) args.unshift('--require', preload);
  const child = spawn(process.execPath, args, { env });

  const server = { log: '', exitCode: null, url: null };
  const closed = new Promise((resolve) => child.on('close', resolve));
  server.stop = () => { child.kill(); return closed; };   // after this, the log is complete

  await new Promise((resolve) => {
    const read = (chunk) => {
      server.log += chunk;
      const listening = /listening on (\S+)/.exec(server.log);
      if (listening) { server.url = listening[1]; resolve(); }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('close', (code) => { server.exitCode = code; resolve(); });
  });
  return server;
}

module.exports = { start, SECRET };
