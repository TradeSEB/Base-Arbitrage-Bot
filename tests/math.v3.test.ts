import { describe, expect, it } from 'vitest';
import { quoteV3ExactIn } from '../src/dex/math/v3.js';
import { getSqrtRatioAtTick } from '../src/dex/math/tickMath.js';

describe('v3 math', () => {
  const sqrtPriceX96 = getSqrtRatioAtTick(0);
  const liquidity = 10n ** 18n;

  it('returns tick 0 sqrt price 2^96', () => {
    expect(sqrtPriceX96).toBe(2n ** 96n);
  });

  it('quotes a zeroForOne swap', () => {
    const quote = quoteV3ExactIn({
      amountIn: 10n ** 15n,
      sqrtPriceX96,
      liquidity,
      fee: 500,
      zeroForOne: true,
    });
    expect(quote.amountOut).toBeGreaterThan(0n);
    expect(quote.feeAmount).toBeGreaterThan(0n);
    expect(quote.sqrtPriceX96After).toBeLessThan(sqrtPriceX96);
  });

  it('quotes a oneForZero swap', () => {
    const quote = quoteV3ExactIn({
      amountIn: 10n ** 15n,
      sqrtPriceX96,
      liquidity,
      fee: 3000,
      zeroForOne: false,
    });
    expect(quote.amountOut).toBeGreaterThan(0n);
    expect(quote.sqrtPriceX96After).toBeGreaterThan(sqrtPriceX96);
  });
});
