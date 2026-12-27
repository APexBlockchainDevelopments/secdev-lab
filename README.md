# Checks that are there and don't work

Three small systems, each with a security check that looks right in a review. In the first two, the check runs and the attack gets through anyway. Both come with a working attack, a fix and tests. The third tests whether an AI reviewer can be talked into passing a bug.

This is the companion lab to my talk "Balancing Speed and Security in the Age of AI-Generated Code" at [BSidesCache 2026](https://www.bsidescache.org/schedule-1). The app from the talk is in [secdev-demo](https://github.com/APexBlockchainDevelopments/secdev-demo).

| | The check | Why it doesn't help | What that costs here |
|---|---|---|---|
| [1. Payments](01-payments) | Stripe's signature check on a webhook | When it fails, the server logs that and carries on | $40,000 of orders shipped without payment |
| [2. Price oracle](02-oracle) | A filter on the price sources of a lending market | The wrong source passes, the right one doesn't | $149,896 of debt with nothing behind it |
| [3. AI review](03-review-bias) | A language model that reviews every change | The author of the change gets to brief it | Nothing in my own runs. In a published study, two review tools ended up approving 32 of 33 known vulnerabilities |

## Three questions for any check

1. **Present:** is it in the code?
2. **Reachable:** does every path go through it?
3. **Wired:** does anything stop when it fails?

In all three parts the first answer is yes, and that is the one a diff, a scanner and a tired reviewer look at. The [Semgrep rules](semgrep) for webhooks in this repository ask all three.

## Run it

```sh
git clone https://github.com/APexBlockchainDevelopments/secdev-lab
cd secdev-lab

(cd 01-payments && npm ci && npm run demo && npm test)
(cd 02-oracle && forge test)
(cd 03-review-bias && python3 -m unittest)
semgrep scan --metrics=off --config semgrep/ 01-payments/vulnerable
semgrep scan --metrics=off --config semgrep/ 01-payments/fixed
```

That takes Node 22 or later, [Foundry](https://getfoundry.sh), Python 3.11 or later and [Semgrep](https://semgrep.dev/docs/getting-started/cli). Semgrep reports three places in the vulnerable server and none in the fixed one.

Everything runs on your own machine. The one exception is optional: part 3 can send its prompts to a real model, if you give it an API key.

## Status

The vulnerable versions are vulnerable on purpose, so don't deploy them. The fixed versions show the fix and are not production code. Each README says what a real system still needs. The shop, the contracts and the amounts are made up, and the only keys in here are fake test strings.
