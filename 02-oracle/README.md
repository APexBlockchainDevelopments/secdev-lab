# A price in the wrong unit

The dollar price of cbETH is two feeds multiplied: cbETH/ETH (about 1.12) times ETH/USD (about 2,200). Here, a routine migration points a lending market at the first feed alone. From then on the market believes that one cbETH costs $1.12.

Solidity can't object, because both numbers are `uint256`. The migration even has a check: it skips every oracle that the new code can't read. The right kind of oracle fails that check. The wrong one passes it.

| | Migration as written | With a price check |
|---|---|---|
| Price the market uses for cbETH | $1.12 | $2,464, because the change is refused |
| What $1.00 of someone's debt buys | $2,376 of their cbETH | Nothing: the borrower is healthy |
| Taking the whole $246,400 position | Costs $103.70 | Not possible |
| Debt left with nothing behind it | $149,896 | $0 |

## Run it

```sh
forge test
```

There is nothing to install besides [Foundry](https://getfoundry.sh), which fetches the compiler (solc 0.8.28) the first time.

## The fix

`applyConfigsChecked()` in [`src/OracleConfigurator.sol`](src/OracleConfigurator.sol) reads the price before a market starts to use it, and asks two things:

1. **Is it between $100 and $100,000?** That stops the exchange rate, and a feed that is two or more decimals off.
2. **Is it within 5% of the price the market uses now?** That stops what the first question can't. ETH/USD on its own says $2,200, which looks fine for cbETH and is 11% too low.

It still skips an oracle that it can't read, and now an event says so. An oracle that it refuses stops the whole migration. Then the owner clears the list and starts over.

What it doesn't solve:

- The price range suits tokens that track ETH. A real list needs a range for each token.
- A price that is up to 5% off gets through. For a borrower close to the limit that can be enough.
- A list that names one market six times can move its price by 26% down or 34% up. Up is enough to borrow more than the collateral is worth.
- If the current oracle is already wrong, the second question blocks the repair as well. A real system needs an independent price to compare with.
- The configurator stays in charge of the markets. It has no way to hand that on.

## Where it comes from

On 15 February 2026, a governance change pointed Moonwell's cbETH market on Base at the cbETH/ETH feed. [Their post-mortem](https://forum.moonwell.fi/t/mip-x43-cbeth-oracle-incident-summary/2068) reports a price of about $1.12 and $1,779,044.83 of bad debt.

The history of that change is public and worth reading. The same pull request had [taken ten entries off the list](https://github.com/moonwell-fi/moonwell-contracts-v2/commit/318d67818a01ecc4404e90e67fc37e46db27fe40), because oracles that combine feeds don't have the `latestRound()` that the new code calls. The [cbETH entry](https://github.com/moonwell-fi/moonwell-contracts-v2/blob/9a6738e189fa903bffa0abf10b9dd7ed2fe73a18/proposals/ChainlinkOracleConfigs.sol#L41-L43) stayed, because it named a plain feed: `cbETHETH_ORACLE`. The right one, `cbETH_ORACLE`, was [already in the repository](https://github.com/moonwell-fi/moonwell-contracts-v2/blob/a9f736700cdc759e82a4c8e471fbb74ff367f1cd/proposals/Configs.sol#L278-L286).

The contracts here are a small model written for this lab, not Moonwell's code, and the amounts are made up.
