// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IUniswapV2Pair {
    function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast);
    function swap(uint256 amount0Out, uint256 amount1Out, address to, bytes calldata data) external;
    function token0() external view returns (address);
}

interface IAerodromePool {
    function getAmountOut(uint256 amountIn, address tokenIn) external view returns (uint256);
    function swap(uint256 amount0Out, uint256 amount1Out, address to, bytes calldata data) external;
    function token0() external view returns (address);
}

interface IUniswapV3Pool {
    function swap(
        address recipient,
        bool zeroForOne,
        int256 amountSpecified,
        uint160 sqrtPriceLimitX96,
        bytes calldata data
    ) external returns (int256 amount0, int256 amount1);
    function token0() external view returns (address);
    function token1() external view returns (address);
}

interface IAavePool {
    function flashLoanSimple(
        address receiverAddress,
        address asset,
        uint256 amount,
        bytes calldata params,
        uint16 referralCode
    ) external;
}

interface IBalancerVault {
    function flashLoan(
        address recipient,
        address[] memory tokens,
        uint256[] memory amounts,
        bytes memory userData
    ) external;
}

/// @title FlashArbExecutor
/// @notice Atomic multi-hop arbitrage executor for Base. Direct pool swaps, optional flash loans.
contract FlashArbExecutor {
    uint8 public constant KIND_V2 = 0;
    uint8 public constant KIND_AERODROME = 1;
    uint8 public constant KIND_V3 = 2;
    uint8 public constant KIND_SLIPSTREAM = 3;

    uint8 public constant PROVIDER_AAVE = 1;
    uint8 public constant PROVIDER_BALANCER = 2;

    uint160 internal constant MIN_SQRT_RATIO = 4295128739;
    uint160 internal constant MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342;

    address public immutable owner;
    address public immutable aavePool;
    address public immutable balancerVault;

    bool public paused;
    uint256 private locked = 1;
    address private activePool;
    address private activeTokenIn;

    struct Hop {
        uint8 kind;
        address pool;
        address tokenIn;
        address tokenOut;
        uint24 fee;
        bool zeroForOne;
    }

    struct ArbParams {
        address startToken;
        uint256 amountIn;
        uint256 minAmountOut;
        uint256 deadline;
        Hop[] hops;
    }

    event ArbExecuted(
        address indexed caller,
        address indexed startToken,
        uint256 amountIn,
        uint256 amountOut,
        uint256 profit,
        bool flash
    );
    event PauseUpdated(bool paused);
    event Rescued(address indexed token, address indexed to, uint256 amount);

    error NotOwner();
    error Paused();
    error Reentrant();
    error Expired();
    error InvalidPath();
    error Unprofitable();
    error CallbackDenied();
    error TransferFailed();
    error UnknownProvider();
    error BadInitiator();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier nonReentrant() {
        if (locked != 1) revert Reentrant();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(address aavePool_, address balancerVault_) {
        owner = msg.sender;
        aavePool = aavePool_;
        balancerVault = balancerVault_;
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PauseUpdated(paused_);
    }

    function rescue(address token, address to, uint256 amount) external onlyOwner {
        _safeTransfer(token, to, amount);
        emit Rescued(token, to, amount);
    }

    function executeInventory(ArbParams calldata params)
        external
        onlyOwner
        whenNotPaused
        nonReentrant
        returns (uint256 amountOut)
    {
        _validate(params);
        _safeTransferFrom(params.startToken, msg.sender, address(this), params.amountIn);
        amountOut = _runHops(params);
        if (amountOut < params.minAmountOut || amountOut <= params.amountIn) revert Unprofitable();
        _safeTransfer(params.startToken, owner, amountOut);
        emit ArbExecuted(msg.sender, params.startToken, params.amountIn, amountOut, amountOut - params.amountIn, false);
    }

    function executeFlash(uint8 provider, ArbParams calldata params)
        external
        onlyOwner
        whenNotPaused
        nonReentrant
    {
        _validate(params);
        bytes memory data = abi.encode(params);
        if (provider == PROVIDER_AAVE) {
            IAavePool(aavePool).flashLoanSimple(address(this), params.startToken, params.amountIn, data, 0);
        } else if (provider == PROVIDER_BALANCER) {
            address[] memory tokens = new address[](1);
            uint256[] memory amounts = new uint256[](1);
            tokens[0] = params.startToken;
            amounts[0] = params.amountIn;
            IBalancerVault(balancerVault).flashLoan(address(this), tokens, amounts, data);
        } else {
            revert UnknownProvider();
        }
    }

    function executeOperation(
        address asset,
        uint256 amount,
        uint256 premium,
        address initiator,
        bytes calldata params
    ) external returns (bool) {
        if (msg.sender != aavePool || initiator != address(this)) revert BadInitiator();
        ArbParams memory arb = abi.decode(params, (ArbParams));
        if (arb.startToken != asset || arb.amountIn != amount) revert InvalidPath();

        uint256 amountOut = _runHops(arb);
        uint256 repay = amount + premium;
        if (amountOut < arb.minAmountOut || amountOut < repay) revert Unprofitable();

        _safeApprove(asset, aavePool, repay);
        uint256 profit = amountOut - repay;
        if (profit > 0) _safeTransfer(asset, owner, profit);
        emit ArbExecuted(owner, asset, amount, amountOut, profit, true);
        return true;
    }

    function receiveFlashLoan(
        address[] memory tokens,
        uint256[] memory amounts,
        uint256[] memory feeAmounts,
        bytes memory userData
    ) external {
        if (msg.sender != balancerVault) revert BadInitiator();
        ArbParams memory arb = abi.decode(userData, (ArbParams));
        if (tokens.length != 1 || arb.startToken != tokens[0] || arb.amountIn != amounts[0]) revert InvalidPath();

        uint256 amountOut = _runHops(arb);
        uint256 repay = amounts[0] + feeAmounts[0];
        if (amountOut < arb.minAmountOut || amountOut < repay) revert Unprofitable();

        _safeTransfer(tokens[0], balancerVault, repay);
        uint256 profit = amountOut - repay;
        if (profit > 0) _safeTransfer(tokens[0], owner, profit);
        emit ArbExecuted(owner, tokens[0], amounts[0], amountOut, profit, true);
    }

    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        _payV3(amount0Delta, amount1Delta, data);
    }

    function pancakeV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        _payV3(amount0Delta, amount1Delta, data);
    }

    function _payV3(int256 amount0Delta, int256 amount1Delta, bytes calldata data) internal {
        if (msg.sender != activePool) revert CallbackDenied();
        address tokenIn = abi.decode(data, (address));
        if (tokenIn != activeTokenIn) revert CallbackDenied();
        uint256 amountToPay = amount0Delta > 0 ? uint256(amount0Delta) : uint256(amount1Delta);
        _safeTransfer(tokenIn, msg.sender, amountToPay);
    }

    function _runHops(ArbParams memory params) internal returns (uint256 amountOut) {
        uint256 current = params.amountIn;
        for (uint256 i = 0; i < params.hops.length; i++) {
            current = _swapHop(params.hops[i], current);
        }
        return current;
    }

    function _swapHop(Hop memory hop, uint256 amountIn) internal returns (uint256 amountOut) {
        if (hop.kind == KIND_V2) {
            return _swapV2(hop, amountIn);
        }
        if (hop.kind == KIND_AERODROME) {
            return _swapAerodrome(hop, amountIn);
        }
        if (hop.kind == KIND_V3 || hop.kind == KIND_SLIPSTREAM) {
            return _swapV3(hop, amountIn);
        }
        revert InvalidPath();
    }

    function _swapV2(Hop memory hop, uint256 amountIn) internal returns (uint256 amountOut) {
        IUniswapV2Pair pair = IUniswapV2Pair(hop.pool);
        (uint112 reserve0, uint112 reserve1, ) = pair.getReserves();
        (uint256 reserveIn, uint256 reserveOut) =
            hop.zeroForOne ? (uint256(reserve0), uint256(reserve1)) : (uint256(reserve1), uint256(reserve0));
        uint256 feeBps = hop.fee == 0 ? 30 : hop.fee;
        uint256 amountInWithFee = amountIn * (10_000 - feeBps);
        amountOut = (amountInWithFee * reserveOut) / (reserveIn * 10_000 + amountInWithFee);

        uint256 beforeBal = IERC20(hop.tokenOut).balanceOf(address(this));
        _safeTransfer(hop.tokenIn, hop.pool, amountIn);
        if (hop.zeroForOne) {
            pair.swap(0, amountOut, address(this), "");
        } else {
            pair.swap(amountOut, 0, address(this), "");
        }
        uint256 received = IERC20(hop.tokenOut).balanceOf(address(this)) - beforeBal;
        if (received < amountOut) amountOut = received;
    }

    function _swapAerodrome(Hop memory hop, uint256 amountIn) internal returns (uint256 amountOut) {
        amountOut = IAerodromePool(hop.pool).getAmountOut(amountIn, hop.tokenIn);
        uint256 beforeBal = IERC20(hop.tokenOut).balanceOf(address(this));
        _safeTransfer(hop.tokenIn, hop.pool, amountIn);
        if (hop.zeroForOne) {
            IAerodromePool(hop.pool).swap(0, amountOut, address(this), "");
        } else {
            IAerodromePool(hop.pool).swap(amountOut, 0, address(this), "");
        }
        uint256 received = IERC20(hop.tokenOut).balanceOf(address(this)) - beforeBal;
        if (received < amountOut) amountOut = received;
    }

    function _swapV3(Hop memory hop, uint256 amountIn) internal returns (uint256 amountOut) {
        activePool = hop.pool;
        activeTokenIn = hop.tokenIn;
        uint256 beforeBal = IERC20(hop.tokenOut).balanceOf(address(this));
        uint160 limit = hop.zeroForOne ? MIN_SQRT_RATIO + 1 : MAX_SQRT_RATIO - 1;
        IUniswapV3Pool(hop.pool).swap(
            address(this),
            hop.zeroForOne,
            int256(amountIn),
            limit,
            abi.encode(hop.tokenIn)
        );
        activePool = address(0);
        activeTokenIn = address(0);
        amountOut = IERC20(hop.tokenOut).balanceOf(address(this)) - beforeBal;
    }

    function _validate(ArbParams calldata params) internal view {
        if (block.timestamp > params.deadline) revert Expired();
        if (params.hops.length < 2 || params.amountIn == 0) revert InvalidPath();
        if (params.hops[0].tokenIn != params.startToken) revert InvalidPath();
        if (params.hops[params.hops.length - 1].tokenOut != params.startToken) revert InvalidPath();
        for (uint256 i = 1; i < params.hops.length; i++) {
            if (params.hops[i].tokenIn != params.hops[i - 1].tokenOut) revert InvalidPath();
        }
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeApprove(address token, address spender, uint256 amount) internal {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.approve.selector, spender, 0));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
        (ok, data) = token.call(abi.encodeWithSelector(IERC20.approve.selector, spender, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}
