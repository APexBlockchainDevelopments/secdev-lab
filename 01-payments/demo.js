#!/usr/bin/env node
// demo.js - the same attack against the vulnerable server and the fixed one.
'use strict';
const { start, SECRET } = require('./lib/start');
const { attack, report } = require('./exploit');

const count = (log, pattern) => (log.match(pattern) || []).length;

(async () => {
  for (const tree of ['vulnerable', 'fixed']) {
    const server = await start(tree, { secret: SECRET });
    console.log(`\n${tree} server, with a webhook secret`);
    report(await attack(server.url));
    await server.stop();
    console.log(`  its log                  ${count(server.log, / 200 \d+ms| 201 \d+ms/g)} normal answers, ` +
      `${count(server.log, / [45]\d\d \d+ms/g)} errors, ` +
      `${count(server.log, /verification failed, continuing/g)} times "verification failed, continuing"`);
  }

  for (const tree of ['vulnerable', 'fixed']) {
    const server = await start(tree);
    console.log(`\n${tree} server, without a webhook secret`);
    if (server.exitCode !== null) console.log(`  exits with code ${server.exitCode}: ${server.log.trim()}`);
    else { report(await attack(server.url)); await server.stop(); }
  }
})();
