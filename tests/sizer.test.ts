import { describe, expect, it } from 'vitest';
import { getAddress } from 'viem';
import { USDC, WETH } from '../src/config/addresses.js';
import { evaluatePath, type SizeContext } from '../src/strategy/sizer.js';
import type { ArbPath, PoolState } from '../src/types.js';
import { PriceOracle } from '../src/strategy/pricing.js';
import type { AppConfig } from '../src/config/env.js';

const weth = getAddress(WETH);
const usdc = getAddress(USDC);

function pool(partial: PoolState): PoolState {
  return partial;
}

describe('path sizing', () => {
  it('detects a cross-dex WETH/USDC dislocation', () => {
    const cheap = pool({
      kind: 'v2',
      dexId: 'uniswap-v2',
      address: getAddress('0x00000000000000000000000000000000000000a1'),
      token0: usdc < weth ? usdc : weth,
      token1: usdc < weth ? weth : usdc,
      reserve0: usdc < weth ? 3_200_000n * 10n ** 6n : 1000n * 10n ** 18n,
      reserve1: usdc < weth ? 1000n * 10n ** 18n : 3_200_000n * 10n ** 6n,
      feeBps: 30,
      blockNumber: 1n,
    });
    const rich = pool({
      kind: 'v2',
      dexId: 'sushiswap-v2',
      address: getAddress('0x00000000000000000000000000000000000000b2'),
      token0: usdc < weth ? usdc : weth,
      token1: usdc < weth ? weth : usdc,
      reserve0: usdc < weth ? 3_000_000n * 10n ** 6n : 1000n * 10n ** 18n,
      reserve1: usdc < weth ? 1000n * 10n ** 18n : 3_000_000n * 10n ** 6n,
      feeBps: 30,
      blockNumber: 1n,
    });

    const pools = new Map<string, PoolState>([
      [cheap.address.toLowerCase(), cheap],
      [rich.address.toLowerCase(), rich],
    ]);

    const path: ArbPath = {
      id: 'test',
      startToken: weth,
      venues: ['uniswap-v2', 'sushiswap-v2'],
      hops: [
        {
          dexId: cheap.dexId,
          kind: 'v2',
          pool: cheap.address,
          tokenIn: weth,
          tokenOut: usdc,
          fee: 30,
          tickSpacing: 0,
          stable: false,
          zeroForOne: weth.toLowerCase() < usdc.toLowerCase(),
        },
        {
          dexId: rich.dexId,
          kind: 'v2',
          pool: rich.address,
          tokenIn: usdc,
          tokenOut: weth,
          fee: 30,
          tickSpacing: 0,
          stable: false,
          zeroForOne: usdc.toLowerCase() < weth.toLowerCase(),
        },
      ],
    };

    const oracle = new PriceOracle(() => [...pools.values()]);
    const config = {
      useFlashLoan: false,
      maxTradeUsd: 750,
      minProfitUsd: 1.5,
    } as AppConfig;

    const ctx: SizeContext = {
      config,
      pools,
      oracle,
      gasCostWei: 0n,
      flashFeeBps: 0,
      ethUsd: 3000,
      blockNumber: 1n,
    };

    const result = evaluatePath(path, 10n ** 18n, ctx);
    expect(result).toBeDefined();
    expect(result!.amountOut).toBeGreaterThan(result!.amountIn);
  });
});
