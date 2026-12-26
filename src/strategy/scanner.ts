import type { Address } from 'viem';
import type { AppConfig } from '../config/env.js';
import { WETH } from '../config/addresses.js';
import { BASE_TOKENS, TOKEN_BY_SYMBOL } from '../config/tokens.js';
import type { Logger } from '../monitoring/logger.js';
import type { ArbPath, PoolRef, PoolState, SizedOpportunity } from '../types.js';
import { findCycles } from './graph.js';
import type { PriceOracle } from './pricing.js';
import { optimizeSize, type SizeContext } from './sizer.js';

export interface ScanInput {
  config: AppConfig;
  refs: PoolRef[];
  pools: Map<string, PoolState>;
  oracle: PriceOracle;
  gasCostWei: bigint;
  flashFeeBps: number;
  blockNumber: bigint;
  logger: Logger;
}

function startTokens(config: AppConfig): Address[] {
  const symbols = config.tokenAllowlist.length > 0 ? config.tokenAllowlist : BASE_TOKENS.map((t) => t.symbol);
  return symbols
    .map((symbol) => TOKEN_BY_SYMBOL.get(symbol.toUpperCase())?.address)
    .filter((address): address is Address => Boolean(address));
}

export function scanOpportunities(input: ScanInput): { paths: ArbPath[]; opportunities: SizedOpportunity[] } {
  const livePools = input.refs.filter((ref) => input.pools.has(ref.address.toLowerCase()));
  const paths = findCycles(livePools, startTokens(input.config), input.config.maxHops, input.pools);
  const ethUsd = input.oracle.usdPrice(WETH) || 0;
  const ctx: SizeContext = {
    config: input.config,
    pools: input.pools,
    oracle: input.oracle,
    gasCostWei: input.gasCostWei,
    flashFeeBps: input.flashFeeBps,
    ethUsd,
    blockNumber: input.blockNumber,
  };

  const opportunities: SizedOpportunity[] = [];
  for (const path of paths) {
    const sized = optimizeSize(path, ctx);
    if (!sized) continue;
    if (sized.netProfitUsd < input.config.minProfitUsd) continue;
    if (sized.profitBps < input.config.minProfitBps) continue;
    if (sized.priceImpactBps > input.config.maxPriceImpactBps * path.hops.length) continue;
    opportunities.push(sized);
  }

  opportunities.sort((a, b) => b.netProfitUsd - a.netProfitUsd);
  input.logger.debug(
    { paths: paths.length, opportunities: opportunities.length, block: input.blockNumber.toString() },
    'scan complete',
  );
  return { paths, opportunities };
}
