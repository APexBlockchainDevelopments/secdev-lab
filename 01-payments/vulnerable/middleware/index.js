// middleware/index.js - standard app middleware.
//
// It was here before the webhook route, and the pull request in ../pr doesn't touch it.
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

module.exports = function mountMiddleware(app) {
  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(securityHeaders);

  // Parse JSON bodies so handlers can just use req.body.
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
};
