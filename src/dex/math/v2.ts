import type { QuoteResult } from '../../types.js';
import { BPS } from '../../utils/bigint.js';

export function getAmountOutV2(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
  feeBps: number,
): bigint {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;
  const feeFactor = BPS - BigInt(feeBps);
  const amountInWithFee = amountIn * feeFactor;
  const numerator = amountInWithFee * reserveOut;
  const denominator = reserveIn * BPS + amountInWithFee;
  return numerator / denominator;
}

export function getAmountInV2(
  amountOut: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
  feeBps: number,
): bigint {
  if (amountOut <= 0n || reserveIn <= 0n || reserveOut <= amountOut) return 0n;
  const feeFactor = BPS - BigInt(feeBps);
  const numerator = reserveIn * amountOut * BPS;
  const denominator = (reserveOut - amountOut) * feeFactor;
  return numerator / denominator + 1n;
}

export function quoteV2(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
  feeBps: number,
): QuoteResult {
  const amountOut = getAmountOutV2(amountIn, reserveIn, reserveOut, feeBps);
  const feeAmount = (amountIn * BigInt(feeBps)) / BPS;
  const spotOut = reserveIn === 0n ? 0n : (amountIn * reserveOut) / reserveIn;
  const priceImpactBps =
    spotOut === 0n ? 0 : Number(((spotOut - amountOut) * BPS) / spotOut);

  return {
    amountIn,
    amountOut,
    feeAmount,
    priceImpactBps: Math.max(0, priceImpactBps),
  };
}

export function spotPriceV2(reserveIn: bigint, reserveOut: bigint, decimalsIn: number, decimalsOut: number): number {
  if (reserveIn === 0n) return 0;
  const inn = Number(reserveIn) / 10 ** decimalsIn;
  const out = Number(reserveOut) / 10 ** decimalsOut;
  return out / inn;
}
