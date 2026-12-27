// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// What the lending market expects: US dollars per whole token, scaled by 1e18. Nothing
/// enforces the unit. A dollar price, an exchange rate and an amount of wei are all uint256.
interface IPriceOracle {
    function latestPrice() external view returns (uint256);
}

/// Part of Chainlink's older feed interface. A single feed has it. An oracle that multiplies two
/// feeds doesn't, because it has no one round to report.
interface IAggregatorV2 {
    function latestRound() external view returns (uint80);
}

/// One Chainlink-style feed. It returns the number it was deployed with, whatever that means.
contract MockChainlinkFeed is IPriceOracle, IAggregatorV2 {
    string public description;
    uint256 private immutable ANSWER;

    constructor(string memory description_, uint256 answer) {
        description = description_;
        ANSWER = answer;
    }

    function latestPrice() external view returns (uint256) {
        return ANSWER;
    }

    function latestRound() external pure returns (uint80) {
        return 1;
    }
}

/// The right price for a token like cbETH: (cbETH / ETH) x (ETH / USD).
contract CompositeOracle is IPriceOracle {
    IPriceOracle public immutable RATIO_FEED; // cbETH / ETH
    IPriceOracle public immutable USD_FEED; // ETH / USD

    constructor(IPriceOracle ratioFeed, IPriceOracle usdFeed) {
        RATIO_FEED = ratioFeed;
        USD_FEED = usdFeed;
    }

    function latestPrice() external view returns (uint256) {
        return RATIO_FEED.latestPrice() * USD_FEED.latestPrice() / 1e18;
    }
}
