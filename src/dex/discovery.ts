import { type Address, type PublicClient, zeroAddress } from 'viem';
import { aerodromeFactoryAbi, slipstreamFactoryAbi } from '../abi/aerodrome.js';
import { uniswapV2FactoryAbi } from '../abi/uniswapV2.js';
import { uniswapV3FactoryAbi } from '../abi/uniswapV3.js';
import { BASE_DEXES } from '../config/dexes.js';
import { BASE_TOKENS, TOKEN_BY_SYMBOL } from '../config/tokens.js';
import type { AppConfig } from '../config/env.js';
import type { DexConfig, PoolRef, TokenInfo } from '../types.js';
import { isZeroAddress, sortTokens } from '../utils/address.js';
import type { Logger } from '../monitoring/logger.js';

function watchedTokens(config: AppConfig): TokenInfo[] {
  if (config.tokenAllowlist.length === 0) return BASE_TOKENS;
  return config.tokenAllowlist
    .map((symbol) => TOKEN_BY_SYMBOL.get(symbol))
    .filter((token): token is TokenInfo => Boolean(token));
}

function uniquePairs(tokens: TokenInfo[]): Array<[TokenInfo, TokenInfo]> {
  const pairs: Array<[TokenInfo, TokenInfo]> = [];
  for (let i = 0; i < tokens.length; i += 1) {
    for (let j = i + 1; j < tokens.length; j += 1) {
      pairs.push([tokens[i]!, tokens[j]!]);
    }
  }
  return pairs;
}

async function discoverV2(
  client: PublicClient,
  dex: DexConfig,
  pairs: Array<[TokenInfo, TokenInfo]>,
): Promise<PoolRef[]> {
  const results = await client.multicall({
    allowFailure: true,
    contracts: pairs.map(([a, b]) => ({
      address: dex.factory,
      abi: uniswapV2FactoryAbi,
      functionName: 'getPair',
      args: [a.address, b.address],
    })),
  });

  const pools: PoolRef[] = [];
  results.forEach((result, index) => {
    if (result.status !== 'success') return;
    const address = result.result as Address;
    if (!address || isZeroAddress(address) || address === zeroAddress) return;
    const [tokenA, tokenB] = pairs[index]!;
    const [token0, token1] = sortTokens(tokenA.address, tokenB.address);
    pools.push({
      dexId: dex.id,
      kind: 'v2',
      address,
      token0,
      token1,
      fee: dex.feeBps ?? 30,
    });
  });
  return pools;
}

async function discoverAerodrome(
  client: PublicClient,
  dex: DexConfig,
  pairs: Array<[TokenInfo, TokenInfo]>,
): Promise<PoolRef[]> {
  const stables = [false, true];
  const calls = pairs.flatMap(([a, b]) =>
    stables.map((stable) => ({
      pair: [a, b] as [TokenInfo, TokenInfo],
      stable,
      contract: {
        address: dex.factory,
        abi: aerodromeFactoryAbi,
        functionName: 'getPool' as const,
        args: [a.address, b.address, stable] as const,
      },
    })),
  );

  const results = await client.multicall({
    allowFailure: true,
    contracts: calls.map((call) => call.contract),
  });

  const pools: PoolRef[] = [];
  results.forEach((result, index) => {
    if (result.status !== 'success') return;
    const address = result.result as Address;
    if (!address || isZeroAddress(address)) return;
    const call = calls[index]!;
    const [token0, token1] = sortTokens(call.pair[0].address, call.pair[1].address);
    pools.push({
      dexId: dex.id,
      kind: 'aerodrome',
      address,
      token0,
      token1,
      stable: call.stable,
    });
  });
  return pools;
}

async function discoverV3(
  client: PublicClient,
  dex: DexConfig,
  pairs: Array<[TokenInfo, TokenInfo]>,
): Promise<PoolRef[]> {
  const fees = dex.v3Fees ?? [500, 3000];
  const calls = pairs.flatMap(([a, b]) =>
    fees.map((fee) => ({
      pair: [a, b] as [TokenInfo, TokenInfo],
      fee,
      contract: {
        address: dex.factory,
        abi: uniswapV3FactoryAbi,
        functionName: 'getPool' as const,
        args: [a.address, b.address, fee] as const,
      },
    })),
  );

  const results = await client.multicall({
    allowFailure: true,
    contracts: calls.map((call) => call.contract),
  });

  const pools: PoolRef[] = [];
  results.forEach((result, index) => {
    if (result.status !== 'success') return;
    const address = result.result as Address;
    if (!address || isZeroAddress(address)) return;
    const call = calls[index]!;
    const [token0, token1] = sortTokens(call.pair[0].address, call.pair[1].address);
    pools.push({
      dexId: dex.id,
      kind: 'v3',
      address,
      token0,
      token1,
      fee: call.fee,
    });
  });
  return pools;
}

async function discoverSlipstream(
  client: PublicClient,
  dex: DexConfig,
  pairs: Array<[TokenInfo, TokenInfo]>,
): Promise<PoolRef[]> {
  const spacings = dex.tickSpacings ?? [1, 50, 100, 200];
  const calls = pairs.flatMap(([a, b]) =>
    spacings.map((tickSpacing) => ({
      pair: [a, b] as [TokenInfo, TokenInfo],
      tickSpacing,
      contract: {
        address: dex.factory,
        abi: slipstreamFactoryAbi,
        functionName: 'getPool' as const,
        args: [a.address, b.address, tickSpacing] as const,
      },
    })),
  );

  const results = await client.multicall({
    allowFailure: true,
    contracts: calls.map((call) => call.contract),
  });

  const pools: PoolRef[] = [];
  results.forEach((result, index) => {
    if (result.status !== 'success') return;
    const address = result.result as Address;
    if (!address || isZeroAddress(address)) return;
    const call = calls[index]!;
    const [token0, token1] = sortTokens(call.pair[0].address, call.pair[1].address);
    pools.push({
      dexId: dex.id,
      kind: 'slipstream',
      address,
      token0,
      token1,
      tickSpacing: call.tickSpacing,
    });
  });
  return pools;
}

export async function discoverPools(
  client: PublicClient,
  config: AppConfig,
  logger: Logger,
): Promise<PoolRef[]> {
  const tokens = watchedTokens(config);
  const pairs = uniquePairs(tokens);
  const enabled = BASE_DEXES.filter((dex) => dex.enabled);
  const discovered: PoolRef[] = [];

  for (const dex of enabled) {
    let pools: PoolRef[] = [];
    if (dex.kind === 'v2') pools = await discoverV2(client, dex, pairs);
    else if (dex.kind === 'aerodrome') pools = await discoverAerodrome(client, dex, pairs);
    else if (dex.kind === 'v3') pools = await discoverV3(client, dex, pairs);
    else pools = await discoverSlipstream(client, dex, pairs);

    logger.info({ dex: dex.id, pools: pools.length }, 'discovered pools');
    discovered.push(...pools);
  }

  const unique = new Map<string, PoolRef>();
  for (const pool of discovered) {
    unique.set(`${pool.dexId}:${pool.address.toLowerCase()}`, pool);
  }
  return [...unique.values()];
}
