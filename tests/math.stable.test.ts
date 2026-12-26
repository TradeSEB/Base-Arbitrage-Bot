import { describe, expect, it } from 'vitest';
import { getAmountOutStable, quoteAerodrome } from '../src/dex/math/stable.js';

describe('aerodrome stable math', () => {
  it('quotes a near-peg stable swap with low slippage', () => {
    const amountOut = getAmountOutStable({
      amountIn: 1_000_000n,
      reserveIn: 1_000_000_000_000n,
      reserveOut: 1_000_000_000_000n,
      decimalsIn: 6,
      decimalsOut: 6,
      feeBps: 5,
    });
    expect(amountOut).toBeGreaterThan(990_000n);
    expect(amountOut).toBeLessThan(1_000_000n);
  });

  it('uses volatile math when pool is not stable', () => {
    const quote = quoteAerodrome({
      amountIn: 10n ** 18n,
      reserveIn: 1000n * 10n ** 18n,
      reserveOut: 3_000_000n * 10n ** 6n,
      decimalsIn: 18,
      decimalsOut: 6,
      feeBps: 30,
      stable: false,
    });
    expect(quote.amountOut).toBeGreaterThan(0n);
  });
});
