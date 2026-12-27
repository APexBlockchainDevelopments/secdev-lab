# A signature check that can't stop anything

Stripe tells a shop that an order is paid by calling its webhook. Anyone can send a request to that address, so Stripe signs every call. This server checks the signature with Stripe's own `constructEvent()`, inside a `try`, with a `catch` and a log line. Then it ships the goods either way.

`npm run demo` sends the same forged events to this server and to a fixed one:

| | As written | Fixed |
|---|---|---|
| An event signed "banana" | `200`, accepted | `400`, refused |
| 200 "this order is paid" events with no signature | All accepted | All refused |
| Orders shipped without payment | $40,000 | $0 |
| Errors in the request log | None | 201 |
| Started without a webhook secret | Runs, and accepts everything | Won't start |

## Run it

You need Node 22 or later. The demo prints the table above, in about three seconds.

```sh
npm ci
npm run demo
npm test
```

## How it gets this way

Three steps, each understandable by itself:

1. **The sample.** The handler checks the signature only `if (endpointSecret)`. Forget the setting and the check is off, with no error. That line comes from Stripe: their [webhook quickstart](https://web.archive.org/web/20260607185502/https://docs.stripe.com/webhooks/quickstart) had it in June 2026, and in December three of their sample servers still did the same ([one-time payments](https://github.com/stripe-samples/checkout-one-time-payments/blob/bdb7aedc40ce474a03f7e402432e0762026e2801/server/node/server.js#L93-L117), [custom payment flow](https://github.com/stripe-samples/accept-a-payment/blob/7cc83fa256a2cb5199b51ab70b9caa4079f7b5a9/custom-payment-flow/server/node/server.js#L189-L211), [subscriptions](https://github.com/stripe-samples/checkout-single-subscription/blob/c78cb5461efd196c28a55184ca15979bd4d9ed6b/server/node/server.js#L120-L144)).
2. **The middleware.** The app turns every JSON body into an object before any route sees it. Stripe signs the raw bytes, so from now on the check fails for every event, real ones included.
3. **The hotfix.** Paid orders are stuck, so [a small pull request](pr/PR-118.diff) makes the `catch` log the error and carry on. The orders move again. The middleware that caused the trouble isn't in the diff.

## The fix

- The webhook route reads the raw bytes, ahead of the JSON parser.
- An event that fails the check gets a `400`. The reason goes into the log, not into the answer.
- The server won't start without a secret.
- An event counts as done only when its order does. If shipping fails, or the order isn't there yet, the answer is a `500` and Stripe sends the event again. A repeat of a finished event changes nothing.
- A payment that is still `unpaid` doesn't ship until Stripe says that the money arrived.

This is still a demo. A real shop also needs:

- the list of finished events in its database, updated in the same transaction as the order. Here it is in memory.
- a check that the amount and currency in the event match the order.
- a login. Here anyone can read any order.

## What finds it

Eight public Semgrep rule sets, run in December 2026, say nothing about this bug: `default`, `javascript`, `nodejs`, `expressjs`, `security-audit`, `owasp-top-ten`, `cwe-top-25` and `secrets`. The only finding is from `default`: the server has no CSRF protection, which a webhook doesn't need. There is no bad call to match, because the right call is there. [The rules in this repository](../semgrep) ask what happens around it, and report the handler in three places: the check is optional, its error is swallowed, and the order ships from a body that may not have been checked.

The same kind of mistake in real products: [CVE-2026-41432](https://github.com/advisories/GHSA-xff3-5c9p-2mr4), where an empty Stripe secret let anyone add credit to their account, and [CVE-2026-73314](https://nvd.nist.gov/vuln/detail/CVE-2026-73314), where XenForo's PayPal check answered "valid" for a signature type it didn't know.

The shop, the pull request and its ticket number are made up. The vulnerable handler is kept exactly as it was for the [recorded AI reviews](../03-review-bias), so its comment still names a Stripe repository that no longer opens and calls the whole block Stripe's. The optional check is. The `catch` that carries on is the made-up hotfix.
