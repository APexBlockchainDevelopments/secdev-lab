// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IAggregatorV2, IPriceOracle} from "./Oracles.sol";
import {LendingMarket} from "./LendingMarket.sol";

/// Moves a list of markets to new price oracles, the way a governance proposal does.
///
/// The new integration calls latestRound(), so it can only use oracles that have it. Both
/// versions below skip the others. That is a fair question about the interface, and it says
/// nothing about the price.
contract OracleConfigurator {
    struct OracleConfig {
        string name;
        LendingMarket market;
        IPriceOracle oracle;
    }

    address public immutable OWNER;
    OracleConfig[] public configs;

    uint256 public constant PRICE_FLOOR = 100e18; // $100
    uint256 public constant PRICE_CEILING = 100_000e18; // $100,000
    uint256 public constant MAX_CHANGE = 0.05e18; // 5%

    event Skipped(string name);

    modifier onlyOwner() {
        require(msg.sender == OWNER, "not owner");
        _;
    }

    constructor() {
        OWNER = msg.sender;
    }

    function add(string calldata name, LendingMarket market, IPriceOracle oracle) external onlyOwner {
        configs.push(OracleConfig(name, market, oracle));
    }

    /// Starts the list over. One bad entry stops the whole migration, so the owner has to be able
    /// to take it back.
    function clear() external onlyOwner {
        delete configs;
    }

    /// A low-level call, because try/catch still reverts on an address without code, and on an
    /// answer that is no uint80.
    function hasRounds(IPriceOracle oracle) public view returns (bool) {
        (bool ok, bytes memory round) = address(oracle).staticcall(abi.encodeCall(IAggregatorV2.latestRound, ()));
        return ok && round.length == 32 && abi.decode(round, (uint256)) <= type(uint80).max;
    }

    /// VULNERABLE. Uses every oracle it can read, whatever its number means.
    function applyConfigs() external onlyOwner {
        for (uint256 i = 0; i < configs.length; i++) {
            OracleConfig storage config = configs[i];
            if (!hasRounds(config.oracle)) continue;
            config.market.setCollateralOracle(config.oracle);
        }
    }

    /// FIXED. The same loop, and the price has to make sense before a market uses it.
    function applyConfigsChecked() external onlyOwner {
        for (uint256 i = 0; i < configs.length; i++) {
            OracleConfig storage config = configs[i];
            if (!hasRounds(config.oracle)) {
                emit Skipped(config.name); // this market stays on its old oracle
                continue;
            }

            uint256 price = config.oracle.latestPrice();
            uint256 current = config.market.collateralOracle().latestPrice();
            uint256 change = price > current ? price - current : current - price;

            // Catches the wrong unit: no token on this list costs $1.12.
            require(price >= PRICE_FLOOR, "price below floor");
            require(price <= PRICE_CEILING, "price above ceiling");
            // Catches the wrong price in the right unit: ETH costs $2,200, and cbETH costs more.
            require(change <= current * MAX_CHANGE / 1e18, "price too far from the current one");

            config.market.setCollateralOracle(config.oracle);
        }
    }
}
