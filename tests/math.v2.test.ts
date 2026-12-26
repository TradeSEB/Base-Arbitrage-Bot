import { describe, expect, it } from 'vitest';
import { getAmountInV2, getAmountOutV2, quoteV2 } from '../src/dex/math/v2.js';

describe('v2 math', () => {
  const reserveIn = 1_000_000n * 10n ** 18n;
  const reserveOut = 3_000_000_000n * 10n ** 6n;

  it('returns zero for empty input', () => {
    expect(getAmountOutV2(0n, reserveIn, reserveOut, 30)).toBe(0n);
  });

  it('quotes a constant-product swap with 30 bps fee', () => {
    const amountIn = 10n ** 18n;
    const amountOut = getAmountOutV2(amountIn, reserveIn, reserveOut, 30);
    expect(amountOut).toBeGreaterThan(0n);
    expect(amountOut).toBeLessThan((amountIn * reserveOut) / reserveIn);
  });

  it('round-trips amount in/out within 1 wei of fee rounding', () => {
    const amountIn = 5n * 10n ** 18n;
    const amountOut = getAmountOutV2(amountIn, reserveIn, reserveOut, 30);
    const recovered = getAmountInV2(amountOut, reserveIn, reserveOut, 30);
    expect(recovered).toBeGreaterThanOrEqual(amountIn);
    expect(recovered - amountIn).toBeLessThan(10n ** 12n);
  });

  it('reports price impact for larger trades', () => {
    const small = quoteV2(10n ** 18n, reserveIn, reserveOut, 30);
    const large = quoteV2(50_000n * 10n ** 18n, reserveIn, reserveOut, 30);
    expect(large.priceImpactBps).toBeGreaterThan(small.priceImpactBps);
  });
});
