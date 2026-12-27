// middleware/index.js - the same middleware, split in two so that server.js can mount the
// webhook route in between. FIXED
'use strict';
const express = require('express');

function requestLogger(req, res, next) {
  const t0 = Date.now();
  res.on('finish', () => {
    process.stdout.write(
      `${new Date().toISOString()} ${req.method} ${req.originalUrl} ` +
      `${res.statusCode} ${Date.now() - t0}ms\n`);
  });
  next();
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
}

// These don't touch the body, so they can run before any route.
exports.mountObservability = function (app) {
  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(securityHeaders);
};

// These replace the raw body with a parsed one, so they come after any route that needs it.
exports.mountBodyParsers = function (app) {
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
};
