import { sameAddress } from '../utils/address.js';
import type { PoolState, QuoteResult } from '../types.js';
import { quoteAerodrome } from './math/stable.js';
import { quoteV2 } from './math/v2.js';
import { quoteV3ExactIn } from './math/v3.js';
import { requireToken } from '../config/tokens.js';

export function quotePool(
  pool: PoolState,
  tokenIn: string,
  tokenOut: string,
  amountIn: bigint,
): QuoteResult {
  if (amountIn <= 0n) {
    return { amountIn, amountOut: 0n, feeAmount: 0n, priceImpactBps: 0 };
  }

  if (pool.kind === 'v2') {
    const zeroForOne = sameAddress(tokenIn, pool.token0);
    if (!zeroForOne && !sameAddress(tokenIn, pool.token1)) {
      throw new Error(`tokenIn ${tokenIn} is not in pool ${pool.address}`);
    }
    if (!sameAddress(tokenOut, zeroForOne ? pool.token1 : pool.token0)) {
      throw new Error(`tokenOut ${tokenOut} is not in pool ${pool.address}`);
    }
    return quoteV2(
      amountIn,
      zeroForOne ? pool.reserve0 : pool.reserve1,
      zeroForOne ? pool.reserve1 : pool.reserve0,
      pool.feeBps,
    );
  }

  if (pool.kind === 'aerodrome') {
    const zeroForOne = sameAddress(tokenIn, pool.token0);
    return quoteAerodrome({
      amountIn,
      reserveIn: zeroForOne ? pool.reserve0 : pool.reserve1,
      reserveOut: zeroForOne ? pool.reserve1 : pool.reserve0,
      decimalsIn: zeroForOne ? pool.decimals0 : pool.decimals1,
      decimalsOut: zeroForOne ? pool.decimals1 : pool.decimals0,
      feeBps: pool.feeBps,
      stable: pool.stable,
    });
  }

  const zeroForOne = sameAddress(tokenIn, pool.token0);
  if (!sameAddress(tokenOut, zeroForOne ? pool.token1 : pool.token0)) {
    throw new Error(`Invalid V3 quote direction for pool ${pool.address}`);
  }
  requireToken(pool.token0);
  requireToken(pool.token1);
  return quoteV3ExactIn({
    amountIn,
    sqrtPriceX96: pool.sqrtPriceX96,
    liquidity: pool.liquidity,
    fee: pool.fee,
    zeroForOne,
  });
}

export function quotePath(
  pools: Map<string, PoolState>,
  hops: { pool: string; tokenIn: string; tokenOut: string }[],
  amountIn: bigint,
): { amountOut: bigint; impactBps: number } {
  let current = amountIn;
  let impactBps = 0;
  for (const hop of hops) {
    const pool = pools.get(hop.pool.toLowerCase());
    if (!pool) return { amountOut: 0n, impactBps: 10_000 };
    const quote = quotePool(pool, hop.tokenIn, hop.tokenOut, current);
    if (quote.amountOut <= 0n) return { amountOut: 0n, impactBps: 10_000 };
    current = quote.amountOut;
    impactBps += quote.priceImpactBps;
  }
  return { amountOut: current, impactBps };
}
