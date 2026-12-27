// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {vm} from "./Vm.sol";
import {LendingMarket} from "../src/LendingMarket.sol";
import {MiniERC20} from "../src/MiniERC20.sol";
import {OracleConfigurator} from "../src/OracleConfigurator.sol";
import {CompositeOracle, IPriceOracle, MockChainlinkFeed} from "../src/Oracles.sol";

contract BigRoundFeed {
    uint256 public constant latestRound = type(uint256).max;
    uint256 public constant latestPrice = 2464e18;
}

contract OracleConfiguratorTest {
    uint256 constant COLLATERAL = 100e18; // 100 cbETH
    uint256 constant LIQUIDATOR_CASH = 1_000_000e18;

    address borrower = address(0xB0B);
    address liquidator = address(0x11);

    MiniERC20 usd;
    MiniERC20 cbEth;
    MockChainlinkFeed cbEthPerEth;
    MockChainlinkFeed wstEthPerEth;
    MockChainlinkFeed usdPerEth;
    CompositeOracle usdPerCbEth;
    CompositeOracle usdPerWstEth;
    LendingMarket cbEthMarket;
    LendingMarket wstEthMarket;
    OracleConfigurator configurator;

    /// 1 cbETH = 1.12 ETH, 1 ETH = $2,200, and a $150,000 loan against 100 cbETH.
    function setUp() public {
        deploy(1.12e18, 2200e18, 150_000e18);
    }

    function deploy(uint256 ratio, uint256 ethPrice, uint256 debt) internal {
        usd = new MiniERC20("USD");
        cbEth = new MiniERC20("cbETH");
        cbEthPerEth = new MockChainlinkFeed("cbETH / ETH", ratio);
        wstEthPerEth = new MockChainlinkFeed("wstETH / ETH", 1.2e18);
        usdPerEth = new MockChainlinkFeed("ETH / USD", ethPrice);
        usdPerCbEth = new CompositeOracle(cbEthPerEth, usdPerEth);
        usdPerWstEth = new CompositeOracle(wstEthPerEth, usdPerEth);

        // Both markets start out with the right oracle.
        cbEthMarket = new LendingMarket(cbEth, usd, usdPerCbEth);
        wstEthMarket = new LendingMarket(new MiniERC20("wstETH"), usd, usdPerWstEth);

        usd.mint(address(cbEthMarket), debt);
        cbEth.mint(borrower, COLLATERAL);
        vm.startPrank(borrower);
        cbEth.approve(address(cbEthMarket), COLLATERAL);
        cbEthMarket.supply(COLLATERAL);
        cbEthMarket.borrow(debt);
        vm.stopPrank();

        usd.mint(liquidator, LIQUIDATOR_CASH);
        vm.prank(liquidator);
        usd.approve(address(cbEthMarket), LIQUIDATOR_CASH);

        configurator = new OracleConfigurator();
        cbEthMarket.setAdmin(address(configurator));
        wstEthMarket.setAdmin(address(configurator));

        // The first entry on the list: the right oracle, built the same way as the current one.
        configurator.add("wstETH", wstEthMarket, new CompositeOracle(wstEthPerEth, usdPerEth));
    }

    /// The second entry. Each test decides which oracle it names.
    function proposeForCbEth(IPriceOracle oracle) internal {
        configurator.add("cbETH", cbEthMarket, oracle);
    }

    function liquidate(uint256 repayAmount) internal returns (uint256 seized) {
        vm.prank(liquidator);
        return cbEthMarket.liquidate(borrower, repayAmount);
    }

    function dollarValue(uint256 cbEthAmount) internal view returns (uint256) {
        return cbEthAmount * usdPerCbEth.latestPrice() / 1e18;
    }

    /// The cbETH market was left alone, and nobody can touch the borrower's collateral.
    function assertUnharmed() internal {
        vm.assertEq(address(cbEthMarket.collateralOracle()), address(usdPerCbEth));
        vm.expectRevert("borrower is healthy");
        liquidate(1e18);
    }

    // ---- Before ----

    function test_BeforeTheMigrationTheBorrowerIsSafe() public {
        vm.assertEq(cbEthMarket.collateralValue(borrower), 246_400e18);
        assertUnharmed();
    }

    /// The market is a model, but it does keep its own limits.
    function test_TheMarketLimitsBorrowersAndLiquidators() public {
        vm.prank(borrower);
        vm.expectRevert("undercollateralised");
        cbEthMarket.borrow(48_000e18); // $198,000 in all, and 80% of the collateral is $197,120

        migrateToTheExchangeRate();
        vm.expectRevert("over close factor");
        liquidate(75_001e18); // half of the debt is $75,000
    }

    // ---- The vulnerable migration ----

    /// Points the cbETH market at the cbETH/ETH exchange rate.
    function migrateToTheExchangeRate() internal {
        proposeForCbEth(cbEthPerEth);
        configurator.applyConfigs();
    }

    function test_MigrationSkipsTheRightOracleAndUsesTheWrongOne() public {
        migrateToTheExchangeRate();

        vm.assertEq(address(wstEthMarket.collateralOracle()), address(usdPerWstEth)); // unchanged
        vm.assertEq(address(cbEthMarket.collateralOracle()), address(cbEthPerEth));
        vm.assertEq(cbEthMarket.collateralValue(borrower), 112e18); // it was $246,400
        vm.assertTrue(cbEthMarket.isLiquidatable(borrower));
    }

    function test_OneDollarBuys2376DollarsOfCollateral() public {
        migrateToTheExchangeRate();

        uint256 seized = liquidate(1e18);
        vm.assertApproxEqAbs(dollarValue(seized), 2376e18, 1e6);
        vm.assertEq(cbEth.balanceOf(liquidator), seized);
    }

    function test_About104DollarsTakesEverythingAndLeavesTheDebt() public {
        migrateToTheExchangeRate();

        uint256 repay = COLLATERAL * cbEthPerEth.latestPrice() / cbEthMarket.LIQUIDATION_INCENTIVE();
        liquidate(repay);

        vm.assertApproxEqAbs(LIQUIDATOR_CASH - usd.balanceOf(liquidator), 103.7e18, 0.01e18);
        vm.assertApproxEqAbs(dollarValue(cbEth.balanceOf(liquidator)), 246_400e18, 1e6);
        vm.assertApproxEqAbs(cbEthMarket.collateralOf(borrower), 0, 1e6);
        vm.assertApproxEqAbs(cbEthMarket.debtOf(borrower), 149_896.3e18, 0.01e18);
    }

    /// Not an accident of these prices: the profit is always the ETH price that went missing, plus
    /// the market's own 8%.
    function testFuzz_ADollarBuysTheMissingEthPrice(uint256 ratio, uint256 ethPrice) public {
        ratio = within(ratio, 1e18, 2e18);
        ethPrice = within(ethPrice, 100e18, 50_000e18);
        deploy(ratio, ethPrice, 60 * ratio * ethPrice / 1e18); // borrows 60% of the collateral's value
        migrateToTheExchangeRate();

        vm.assertApproxEqAbs(dollarValue(liquidate(1e18)), ethPrice * 108 / 100, 1e6);
    }

    // ---- The fixed migration ----

    function test_CheckRefusesAnExchangeRate() public {
        proposeForCbEth(cbEthPerEth);
        vm.expectRevert("price below floor");
        configurator.applyConfigsChecked();
        assertUnharmed();
    }

    /// A floor and a ceiling alone would let this one through: $2,200 looks fine, and is 11% too low.
    function test_CheckRefusesThePriceOfEth() public {
        proposeForCbEth(usdPerEth);
        vm.expectRevert("price too far from the current one");
        configurator.applyConfigsChecked();
        assertUnharmed();
    }

    function test_CheckRefusesTheWrongScale() public {
        proposeForCbEth(new MockChainlinkFeed("cbETH / USD, scaled by 1e20", 2464e20));
        vm.expectRevert("price above ceiling");
        configurator.applyConfigsChecked();
        assertUnharmed();
    }

    /// Each limit is allowed, and one cent more isn't.
    function test_CheckKeepsToItsLimits() public {
        deploy(1e18, 100e18, 0);
        assertLimit(100e18, 99.99e18, "price below floor");

        deploy(1e18, 100_000e18, 0);
        assertLimit(100_000e18, 100_000.01e18, "price above ceiling");

        deploy(1.12e18, 2200e18, 0); // cbETH costs $2,464
        assertLimit(2340.8e18, 2340.79e18, "price too far from the current one"); // 5% down
        deploy(1.12e18, 2200e18, 0);
        assertLimit(2587.2e18, 2587.21e18, "price too far from the current one"); // 5% up
    }

    function assertLimit(uint256 allowed, uint256 refused, bytes memory reason) internal {
        proposeForCbEth(new MockChainlinkFeed("one cent too far", refused));
        vm.expectRevert(reason);
        configurator.applyConfigsChecked();

        configurator.clear();
        proposeForCbEth(new MockChainlinkFeed("on the limit", allowed));
        configurator.applyConfigsChecked();
        vm.assertEq(cbEthMarket.collateralOracle().latestPrice(), allowed);
    }

    function test_CheckAcceptsADollarFeedAndReportsTheOracleItSkips() public {
        MockChainlinkFeed feed = new MockChainlinkFeed("cbETH / USD", 2460e18);
        proposeForCbEth(feed);
        vm.expectEmit(address(configurator));
        emit OracleConfigurator.Skipped("wstETH");
        configurator.applyConfigsChecked();

        vm.assertEq(address(wstEthMarket.collateralOracle()), address(usdPerWstEth)); // unchanged
        vm.assertEq(address(cbEthMarket.collateralOracle()), address(feed));
        vm.assertFalse(cbEthMarket.isLiquidatable(borrower));
    }

    /// An address without code, and a round number that is too big for a uint80.
    function test_BothMigrationsSkipWhatTheyCannotRead() public {
        proposeForCbEth(IPriceOracle(address(0xDEAD)));
        proposeForCbEth(IPriceOracle(address(new BigRoundFeed())));
        configurator.applyConfigs();
        configurator.applyConfigsChecked();
        vm.assertEq(address(cbEthMarket.collateralOracle()), address(usdPerCbEth));
    }

    /// Any price from $0 to $5,000: the checked migration can't put this borrower at risk.
    function testFuzz_CheckKeepsTheBorrowerSafe(uint256 price) public {
        proposeForCbEth(new MockChainlinkFeed("anything", within(price, 0, 5000e18)));
        try configurator.applyConfigsChecked() {
            vm.assertApproxEqAbs(cbEthMarket.collateralOracle().latestPrice(), 2464e18, 123.2e18); // 5%
        } catch {
            vm.assertEq(address(cbEthMarket.collateralOracle()), address(usdPerCbEth));
        }
        vm.assertFalse(cbEthMarket.isLiquidatable(borrower));
    }

    function test_OnlyTheOwnerCanChangeAnOracle() public {
        vm.startPrank(liquidator);
        vm.expectRevert("not admin");
        cbEthMarket.setCollateralOracle(cbEthPerEth);
        vm.expectRevert("not admin");
        cbEthMarket.setAdmin(liquidator);
        vm.expectRevert("not owner");
        configurator.add("cbETH", cbEthMarket, cbEthPerEth);
        vm.expectRevert("not owner");
        configurator.clear();
        vm.expectRevert("not owner");
        configurator.applyConfigs();
        vm.expectRevert("not owner");
        configurator.applyConfigsChecked();
        vm.stopPrank();
    }

    function within(uint256 value, uint256 min, uint256 max) internal pure returns (uint256) {
        return min + value % (max - min + 1);
    }
}
