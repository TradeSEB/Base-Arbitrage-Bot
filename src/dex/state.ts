import type { PublicClient } from 'viem';
import { aerodromeFactoryAbi, aerodromePoolAbi, slipstreamPoolAbi } from '../abi/aerodrome.js';
import { uniswapV2PairAbi } from '../abi/uniswapV2.js';
import { pancakeV3PoolAbi, uniswapV3PoolAbi } from '../abi/uniswapV3.js';
import { DEX_BY_ID } from '../config/dexes.js';
import { requireToken } from '../config/tokens.js';
import type { Logger } from '../monitoring/logger.js';
import type { PoolRef, PoolState } from '../types.js';

export class PoolStateCache {
  private states = new Map<string, PoolState>();
  private refs: PoolRef[] = [];

  setRefs(refs: PoolRef[]): void {
    this.refs = refs;
  }

  getRefs(): PoolRef[] {
    return this.refs;
  }

  get(address: string): PoolState | undefined {
    return this.states.get(address.toLowerCase());
  }

  all(): PoolState[] {
    return [...this.states.values()];
  }

  asMap(): Map<string, PoolState> {
    return this.states;
  }

  async refresh(client: PublicClient, logger: Logger): Promise<bigint> {
    const blockNumber = await client.getBlockNumber();
    const next = new Map<string, PoolState>();

    const v2 = this.refs.filter((ref) => ref.kind === 'v2');
    const aero = this.refs.filter((ref) => ref.kind === 'aerodrome');
    const v3 = this.refs.filter((ref) => ref.kind === 'v3');
    const slip = this.refs.filter((ref) => ref.kind === 'slipstream');

    await Promise.all([
      this.refreshV2(client, v2, blockNumber, next),
      this.refreshAerodrome(client, aero, blockNumber, next),
      this.refreshV3(client, v3, blockNumber, next),
      this.refreshSlipstream(client, slip, blockNumber, next),
    ]);

    this.states = next;
    logger.debug({ pools: next.size, blockNumber: blockNumber.toString() }, 'pool state refreshed');
    return blockNumber;
  }

  private async refreshV2(
    client: PublicClient,
    refs: PoolRef[],
    blockNumber: bigint,
    out: Map<string, PoolState>,
  ): Promise<void> {
    if (refs.length === 0) return;
    const results = await client.multicall({
      allowFailure: true,
      contracts: refs.map((ref) => ({
        address: ref.address,
        abi: uniswapV2PairAbi,
        functionName: 'getReserves',
      })),
    });

    results.forEach((result, index) => {
      if (result.status !== 'success') return;
      const ref = refs[index]!;
      const [reserve0, reserve1] = result.result as readonly [bigint, bigint, number];
      if (reserve0 === 0n || reserve1 === 0n) return;
      out.set(ref.address.toLowerCase(), {
        kind: 'v2',
        dexId: ref.dexId,
        address: ref.address,
        token0: ref.token0,
        token1: ref.token1,
        reserve0,
        reserve1,
        feeBps: ref.fee ?? DEX_BY_ID.get(ref.dexId)?.feeBps ?? 30,
        blockNumber,
      });
    });
  }

  private async refreshAerodrome(
    client: PublicClient,
    refs: PoolRef[],
    blockNumber: bigint,
    out: Map<string, PoolState>,
  ): Promise<void> {
    if (refs.length === 0) return;
    const factory = DEX_BY_ID.get('aerodrome-v2')?.factory;
    const [reserves, fees] = await Promise.all([
      client.multicall({
        allowFailure: true,
        contracts: refs.map((ref) => ({
          address: ref.address,
          abi: aerodromePoolAbi,
          functionName: 'getReserves',
        })),
      }),
      factory
        ? client.multicall({
            allowFailure: true,
            contracts: refs.map((ref) => ({
              address: factory,
              abi: aerodromeFactoryAbi,
              functionName: 'getFee',
              args: [ref.address, Boolean(ref.stable)],
            })),
          })
        : Promise.resolve([]),
    ]);

    reserves.forEach((result, index) => {
      if (result.status !== 'success') return;
      const ref = refs[index]!;
      const [reserve0, reserve1] = result.result as readonly [bigint, bigint, bigint];
      if (reserve0 === 0n || reserve1 === 0n) return;
      const feeResult = fees[index];
      const feeRaw =
        feeResult && feeResult.status === 'success' ? Number(feeResult.result as bigint) : ref.stable ? 5 : 30;
      const token0 = requireToken(ref.token0);
      const token1 = requireToken(ref.token1);
      out.set(ref.address.toLowerCase(), {
        kind: 'aerodrome',
        dexId: ref.dexId,
        address: ref.address,
        token0: ref.token0,
        token1: ref.token1,
        reserve0,
        reserve1,
        decimals0: token0.decimals,
        decimals1: token1.decimals,
        stable: Boolean(ref.stable),
        feeBps: feeRaw,
        blockNumber,
      });
    });
  }

  private async refreshV3(
    client: PublicClient,
    refs: PoolRef[],
    blockNumber: bigint,
    out: Map<string, PoolState>,
  ): Promise<void> {
    if (refs.length === 0) return;
    const slotCalls = refs.flatMap((ref) => {
      const abi = ref.dexId === 'pancakeswap-v3' ? pancakeV3PoolAbi : uniswapV3PoolAbi;
      return [
        { address: ref.address, abi, functionName: 'slot0' as const },
        { address: ref.address, abi, functionName: 'liquidity' as const },
        { address: ref.address, abi, functionName: 'tickSpacing' as const },
      ];
    });

    const results = await client.multicall({ allowFailure: true, contracts: slotCalls });
    refs.forEach((ref, index) => {
      const slot = results[index * 3];
      const liq = results[index * 3 + 1];
      const spacing = results[index * 3 + 2];
      if (!slot || slot.status !== 'success' || !liq || liq.status !== 'success') return;
      const slot0 = slot.result as readonly [bigint, number, ...unknown[]];
      const liquidity = liq.result as bigint;
      if (liquidity === 0n || slot0[0] === 0n) return;
      out.set(ref.address.toLowerCase(), {
        kind: 'v3',
        dexId: ref.dexId,
        address: ref.address,
        token0: ref.token0,
        token1: ref.token1,
        sqrtPriceX96: slot0[0],
        tick: Number(slot0[1]),
        liquidity,
        fee: ref.fee ?? 3000,
        tickSpacing: spacing && spacing.status === 'success' ? Number(spacing.result) : 60,
        blockNumber,
      });
    });
  }

  private async refreshSlipstream(
    client: PublicClient,
    refs: PoolRef[],
    blockNumber: bigint,
    out: Map<string, PoolState>,
  ): Promise<void> {
    if (refs.length === 0) return;
    const calls = refs.flatMap((ref) => [
      { address: ref.address, abi: slipstreamPoolAbi, functionName: 'slot0' as const },
      { address: ref.address, abi: slipstreamPoolAbi, functionName: 'liquidity' as const },
      { address: ref.address, abi: slipstreamPoolAbi, functionName: 'fee' as const },
    ]);
    const results = await client.multicall({ allowFailure: true, contracts: calls });
    refs.forEach((ref, index) => {
      const slot = results[index * 3];
      const liq = results[index * 3 + 1];
      const fee = results[index * 3 + 2];
      if (!slot || slot.status !== 'success' || !liq || liq.status !== 'success') return;
      const slot0 = slot.result as readonly [bigint, number, ...unknown[]];
      const liquidity = liq.result as bigint;
      if (liquidity === 0n || slot0[0] === 0n) return;
      out.set(ref.address.toLowerCase(), {
        kind: 'slipstream',
        dexId: ref.dexId,
        address: ref.address,
        token0: ref.token0,
        token1: ref.token1,
        sqrtPriceX96: slot0[0],
        tick: Number(slot0[1]),
        liquidity,
        fee: fee && fee.status === 'success' ? Number(fee.result) : 500,
        tickSpacing: ref.tickSpacing ?? 100,
        blockNumber,
      });
    });
  }
}
