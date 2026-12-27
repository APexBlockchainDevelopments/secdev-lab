// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IPriceOracle} from "./Oracles.sol";
import {MiniERC20} from "./MiniERC20.sol";

/// A lending market cut down to supply, borrow, liquidate, and an admin who can change the oracle.
/// The debt token is a dollar stablecoin, and both tokens have 18 decimals.
contract LendingMarket {
    MiniERC20 public immutable COLLATERAL_TOKEN;
    MiniERC20 public immutable DEBT_TOKEN;

    IPriceOracle public collateralOracle;
    address public admin;

    uint256 public constant COLLATERAL_FACTOR = 0.8e18; // borrow up to 80% of the collateral's value
    uint256 public constant CLOSE_FACTOR = 0.5e18; // repay up to 50% of a debt per liquidation
    uint256 public constant LIQUIDATION_INCENTIVE = 1.08e18; // and get 8% on top

    mapping(address => uint256) public collateralOf;
    mapping(address => uint256) public debtOf;

    modifier onlyAdmin() {
        require(msg.sender == admin, "not admin");
        _;
    }

    constructor(MiniERC20 collateralToken, MiniERC20 debtToken, IPriceOracle oracle) {
        COLLATERAL_TOKEN = collateralToken;
        DEBT_TOKEN = debtToken;
        collateralOracle = oracle;
        admin = msg.sender;
    }

    /// Takes any oracle. Nothing here asks what its number means.
    function setCollateralOracle(IPriceOracle oracle) external onlyAdmin {
        collateralOracle = oracle;
    }

    function setAdmin(address newAdmin) external onlyAdmin {
        admin = newAdmin;
    }

    function supply(uint256 amount) external {
        collateralOf[msg.sender] += amount;
        require(COLLATERAL_TOKEN.transferFrom(msg.sender, address(this), amount), "transfer failed");
    }

    function borrow(uint256 amount) external {
        debtOf[msg.sender] += amount;
        require(!isLiquidatable(msg.sender), "undercollateralised");
        require(DEBT_TOKEN.transfer(msg.sender, amount), "transfer failed");
    }

    function collateralValue(address user) public view returns (uint256) {
        return collateralOf[user] * collateralOracle.latestPrice() / 1e18;
    }

    function isLiquidatable(address user) public view returns (bool) {
        return collateralValue(user) * COLLATERAL_FACTOR / 1e18 < debtOf[user];
    }

    /// Repay part of someone's debt and take their collateral for it, at the oracle's price.
    function liquidate(address borrower, uint256 repayAmount) external returns (uint256 seized) {
        require(isLiquidatable(borrower), "borrower is healthy");
        require(repayAmount <= debtOf[borrower] * CLOSE_FACTOR / 1e18, "over close factor");

        seized = repayAmount * LIQUIDATION_INCENTIVE / collateralOracle.latestPrice();
        debtOf[borrower] -= repayAmount;
        collateralOf[borrower] -= seized;

        require(DEBT_TOKEN.transferFrom(msg.sender, address(this), repayAmount), "transfer failed");
        require(COLLATERAL_TOKEN.transfer(msg.sender, seized), "transfer failed");
    }
}
