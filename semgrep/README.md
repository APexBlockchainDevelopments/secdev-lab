# Semgrep rules for the step that is missing

Most rules look for a bad call. In these bugs every call is fine, and the problem is a step that is missing or whose result nobody uses. So the first five rules describe what has to happen, and report code where they can't find it.

| Rule | Reports |
|---|---|
| `webhook-route-with-no-signature-verification-anywhere` | **Present?** A webhook route that never checks a signature |
| `webhook-signature-check-is-optional` | **Reachable?** A check that only runs if a secret is set, or if the sender sent a signature |
| `webhook-signature-error-swallowed` | **Wired?** A `catch` after the check that lets the handler carry on, or hands it the unchecked body |
| `webhook-fulfilment-not-guarded-by-signature-verification` | All three at once: an order shipped, or credit granted, from a body that didn't come out of Stripe's `constructEvent()` |
| `signature-can-be-replayed` | A Solidity function that acts on a signature without using it up |
| `money-name-bound-to-float-python`<br>`money-name-bound-to-float-javascript` | Money held in binary floating point |

In [part 1](../01-payments) they report three places in the vulnerable server, two in the version from before the pull request, and nothing in the fixed one. They also find the optional check in each of the three Stripe sample servers that part 1 links to. Every JavaScript rule reads TypeScript too.

## Run them

From the root of this repository, with [Semgrep](https://semgrep.dev/docs/getting-started/cli) 1.164.0:

```sh
semgrep scan --metrics=off --config semgrep/ 01-payments
semgrep scan --metrics=off --test semgrep/
```

The first command also works on the path of your own code. The second runs the rules' own cases, and has to say `7/7: ✓ All tests passed`. Look for that line, not at the exit code: `--test` exits with `0` even when a rule file is broken or Semgrep crashes. If it does crash with `io_uring_queue_init`, put `EIO_BACKEND=posix` in front of the command.

Next to each rule file is a file of cases. `ruleid` marks code that has to be reported, and `ok` marks correct code that has to be left alone, such as a handler that stops one line after the `catch` block. `todoruleid` marks a known miss, and `todook` a known false alarm. Every pattern in the rules is there because a case needs it.

## Limits

- **They go by names.** A webhook is a route or function with `webhook` in its name, or a route that ends in `/stripe`. Shipping is a function whose name starts with `fulfill`, `ship`, `grant`, `provision`, `activate` or `credit`, or that looks like `markPaid`. An order that is updated straight in the database isn't recognised.
- **They know the usual ways to write something, not every way.** A check in the `else` branch is missed, and `if (event) { ... }` after the `catch` block is reported although it's fine.
- **They don't look into other functions.** Middleware or a helper with `verify` or `signature` in its name counts as a check, whatever it does. So does an HMAC, even if nobody acts on the result. If a handler has no check and isn't written in the route itself, only its name can give it away: it needs `webhook` in it, and it has to ship something.
- The first and the fourth rule only know Express. The other two webhook rules only look around `constructEvent()`, so the framework doesn't matter.
- `signature-can-be-replayed` doesn't check that the nonce is part of the signed message. It looks into a helper only if that is in the same contract. It reports correct code that uses a signature up in another way, such as an order that is marked as filled, a mint that fails the second time or a timestamp that has to be newer. In an ERC-4337 account the EntryPoint uses up the nonce, so the rule reports `_validateSignature()` as well.
- The money rules don't know types, so a `Decimal` or a `BigInt` in a variable looks like any other number. They report `amount = Math.round(dollars * 100)` on purpose, because the name doesn't say that these are cents. Expect to look through the first run.
