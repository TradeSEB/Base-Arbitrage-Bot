import type { QuoteResult } from '../../types.js';
import { BPS, E6 } from '../../utils/bigint.js';
import {
  getAmount0Delta,
  getAmount1Delta,
  getNextSqrtPriceFromInput,
} from './sqrtPriceMath.js';
import { MAX_SQRT_RATIO, MIN_SQRT_RATIO } from './tickMath.js';

export function quoteV3ExactIn(params: {
  amountIn: bigint;
  sqrtPriceX96: bigint;
  liquidity: bigint;
  fee: number;
  zeroForOne: boolean;
}): QuoteResult {
  const { amountIn, sqrtPriceX96, liquidity, fee, zeroForOne } = params;
  if (amountIn <= 0n || liquidity <= 0n || sqrtPriceX96 <= 0n) {
    return { amountIn, amountOut: 0n, feeAmount: 0n, priceImpactBps: 0 };
  }

  const feeAmount = (amountIn * BigInt(fee)) / E6;
  const amountInLessFee = amountIn - feeAmount;
  const sqrtLimit = zeroForOne ? MIN_SQRT_RATIO + 1n : MAX_SQRT_RATIO - 1n;

  let sqrtNext = getNextSqrtPriceFromInput(sqrtPriceX96, liquidity, amountInLessFee, zeroForOne);
  if (zeroForOne && sqrtNext < sqrtLimit) sqrtNext = sqrtLimit;
  if (!zeroForOne && sqrtNext > sqrtLimit) sqrtNext = sqrtLimit;

  const amountOut = zeroForOne
    ? getAmount1Delta(sqrtNext, sqrtPriceX96, liquidity, false)
    : getAmount0Delta(sqrtPriceX96, sqrtNext, liquidity, false);

  const spotOut = spotAmountOut(amountInLessFee, sqrtPriceX96, zeroForOne);
  const priceImpactBps =
    spotOut === 0n ? 0 : Number(((spotOut - amountOut) * BPS) / (spotOut === 0n ? 1n : spotOut));

  return {
    amountIn,
    amountOut,
    feeAmount,
    priceImpactBps: Math.max(0, priceImpactBps),
    sqrtPriceX96After: sqrtNext,
  };
}

export function spotAmountOut(amountIn: bigint, sqrtPriceX96: bigint, zeroForOne: boolean): bigint {
  if (zeroForOne) {
    return (amountIn * sqrtPriceX96 * sqrtPriceX96) / (Q192());
  }
  return (amountIn * Q192()) / (sqrtPriceX96 * sqrtPriceX96);
}

function Q192(): bigint {
  return 2n ** 192n;
}

export function v3SpotPriceToken1PerToken0(sqrtPriceX96: bigint, decimals0: number, decimals1: number): number {
  const price = Number(sqrtPriceX96) / Number(2n ** 96n);
  const raw = price * price;
  return raw * 10 ** (decimals0 - decimals1);
}
