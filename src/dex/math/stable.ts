import type { QuoteResult } from '../../types.js';
import { BPS, E18 } from '../../utils/bigint.js';
import { quoteV2 } from './v2.js';

function scaleToE18(amount: bigint, decimals: number): bigint {
  if (decimals === 18) return amount;
  if (decimals < 18) return amount * 10n ** BigInt(18 - decimals);
  return amount / 10n ** BigInt(decimals - 18);
}

function scaleFromE18(amount: bigint, decimals: number): bigint {
  if (decimals === 18) return amount;
  if (decimals < 18) return amount / 10n ** BigInt(18 - decimals);
  return amount * 10n ** BigInt(decimals - 18);
}

function kStable(x: bigint, y: bigint): bigint {
  const a = (x * y) / E18;
  const b = (x * x) / E18 + (y * y) / E18;
  return (a * b) / E18;
}

function fStable(x0: bigint, y: bigint): bigint {
  return (x0 * (((y * y) / E18) * y) ) / E18 + ((((x0 * x0) / E18) * x0) * y) / E18;
}

function dStable(x0: bigint, y: bigint): bigint {
  return (3n * x0 * ((y * y) / E18)) / E18 + (((x0 * x0) / E18) * x0) / E18;
}

function getY(x0: bigint, xy: bigint, yGuess: bigint): bigint {
  let y = yGuess;
  for (let i = 0; i < 255; i += 1) {
    const yPrev = y;
    const k = fStable(x0, y);
    const d = dStable(x0, y);
    if (d === 0n) return y;
    if (k < xy) {
      const dy = ((xy - k) * E18) / d;
      y = y + dy;
    } else {
      const dy = ((k - xy) * E18) / d;
      y = y > dy ? y - dy : 1n;
    }
    if (y > yPrev) {
      if (y - yPrev <= 1n) return y;
    } else if (yPrev - y <= 1n) {
      return y;
    }
  }
  return y;
}

export function getAmountOutStable(params: {
  amountIn: bigint;
  reserveIn: bigint;
  reserveOut: bigint;
  decimalsIn: number;
  decimalsOut: number;
  feeBps: number;
}): bigint {
  const { amountIn, reserveIn, reserveOut, decimalsIn, decimalsOut, feeBps } = params;
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;

  const amountInAfterFee = amountIn - (amountIn * BigInt(feeBps)) / BPS;
  const rIn = scaleToE18(reserveIn, decimalsIn);
  const rOut = scaleToE18(reserveOut, decimalsOut);
  const scaledIn = scaleToE18(amountInAfterFee, decimalsIn);
  const xy = kStable(rIn, rOut);
  const y = rOut - getY(scaledIn + rIn, xy, rOut);
  return scaleFromE18(y, decimalsOut);
}

export function quoteAerodrome(params: {
  amountIn: bigint;
  reserveIn: bigint;
  reserveOut: bigint;
  decimalsIn: number;
  decimalsOut: number;
  feeBps: number;
  stable: boolean;
}): QuoteResult {
  if (!params.stable) {
    return quoteV2(params.amountIn, params.reserveIn, params.reserveOut, params.feeBps);
  }

  const amountOut = getAmountOutStable(params);
  const feeAmount = (params.amountIn * BigInt(params.feeBps)) / BPS;
  const spotOut =
    params.reserveIn === 0n ? 0n : (params.amountIn * params.reserveOut) / params.reserveIn;
  const priceImpactBps =
    spotOut === 0n ? 0 : Number(((spotOut - amountOut) * BPS) / spotOut);

  return {
    amountIn: params.amountIn,
    amountOut,
    feeAmount,
    priceImpactBps: Math.max(0, priceImpactBps),
  };
}
