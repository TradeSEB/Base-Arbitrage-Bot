import type { Address } from 'viem';
import { USDC, WETH } from '../config/addresses.js';
import { requireToken } from '../config/tokens.js';
import { quotePool } from '../dex/quote.js';
import type { PoolState } from '../types.js';
import { toUnit } from '../utils/bigint.js';
import { sameAddress } from '../utils/address.js';

export class PriceOracle {
  constructor(private readonly pools: () => PoolState[]) {}

  usdPrice(token: Address): number {
    if (sameAddress(token, USDC)) return 1;
    const info = requireToken(token);
    const direct = this.bestQuote(token, USDC);
    if (direct > 0) return direct;

    if (!sameAddress(token, WETH)) {
      const inWeth = this.bestQuote(token, WETH);
      const wethUsd = this.usdPrice(WETH);
      if (inWeth > 0 && wethUsd > 0) return inWeth * wethUsd;
    }

    if (info.stable) return 1;
    return 0;
  }

  toUsd(token: Address, amount: bigint): number {
    const info = requireToken(token);
    return toUnit(amount, info.decimals) * this.usdPrice(token);
  }

  fromUsd(token: Address, usd: number): bigint {
    const info = requireToken(token);
    const price = this.usdPrice(token);
    if (price <= 0) return 0n;
    const units = usd / price;
    const scaled = units * 10 ** info.decimals;
    return BigInt(Math.max(0, Math.floor(scaled)));
  }

  private bestStableQuote(tokenIn: Address, tokenOut: Address): number {
    return this.bestQuote(tokenIn, tokenOut);
  }

  private bestQuote(tokenIn: Address, tokenOut: Address): number {
    const inInfo = requireToken(tokenIn);
    const outInfo = requireToken(tokenOut);
    const probe = 10n ** BigInt(Math.min(inInfo.decimals, 6));
    let best = 0;
    for (const pool of this.pools()) {
      const tokens = [pool.token0.toLowerCase(), pool.token1.toLowerCase()];
      if (!tokens.includes(tokenIn.toLowerCase()) || !tokens.includes(tokenOut.toLowerCase())) {
        continue;
      }
      try {
        const quote = quotePool(pool, tokenIn, tokenOut, probe);
        const px = toUnit(quote.amountOut, outInfo.decimals) / toUnit(probe, inInfo.decimals);
        if (px > best) best = px;
      } catch {
        // skip incompatible pool
      }
    }
    return best;
  }
}
