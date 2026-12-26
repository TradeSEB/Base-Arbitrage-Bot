import type { Address, PublicClient } from 'viem';
import { aerodromePoolAbi, slipstreamPoolAbi } from '../abi/aerodrome.js';
import { uniswapV2PairAbi } from '../abi/uniswapV2.js';
import { pancakeV3PoolAbi, quoterV2Abi, uniswapV3PoolAbi } from '../abi/uniswapV3.js';
import { DEX_BY_ID } from '../config/dexes.js';
import { quoteV3ExactIn } from '../dex/math/v3.js';
import { getAmountOutV2 } from '../dex/math/v2.js';
import type { Logger } from '../monitoring/logger.js';
import type { SizedOpportunity } from '../types.js';
import { errorMessage } from '../utils/errors.js';

export async function simulateOpportunity(
  client: PublicClient,
  opportunity: SizedOpportunity,
  logger: Logger,
): Promise<{ amountOut: bigint; ok: boolean }> {
  let amount = opportunity.amountIn;

  try {
    for (const hop of opportunity.path.hops) {
      const next = await quoteHop(client, hop, amount);
      if (next <= 0n) return { amountOut: 0n, ok: false };
      amount = next;
    }

    const localOut = opportunity.amountOut;
    const delta = localOut > amount ? localOut - amount : amount - localOut;
    const deviationBps = localOut === 0n ? 10_000 : Number((delta * 10_000n) / localOut);

    if (deviationBps > 75) {
      logger.warn(
        {
          path: opportunity.path.id,
          localOut: localOut.toString(),
          simulated: amount.toString(),
          deviationBps,
        },
        'simulation diverged from local quote',
      );
    }

    return { amountOut: amount, ok: amount > opportunity.amountIn };
  } catch (error) {
    logger.warn({ err: errorMessage(error), path: opportunity.path.id }, 'on-chain simulation failed');
    return { amountOut: 0n, ok: false };
  }
}

async function quoteHop(
  client: PublicClient,
  hop: SizedOpportunity['path']['hops'][number],
  amountIn: bigint,
): Promise<bigint> {
  if (hop.kind === 'aerodrome') {
    return client.readContract({
      address: hop.pool,
      abi: aerodromePoolAbi,
      functionName: 'getAmountOut',
      args: [amountIn, hop.tokenIn],
    });
  }

  if (hop.kind === 'v2') {
    const reserves = await client.readContract({
      address: hop.pool,
      abi: uniswapV2PairAbi,
      functionName: 'getReserves',
    });
    const reserveIn = hop.zeroForOne ? reserves[0] : reserves[1];
    const reserveOut = hop.zeroForOne ? reserves[1] : reserves[0];
    return getAmountOutV2(amountIn, reserveIn, reserveOut, hop.fee || 30);
  }

  const quoted = await quoteWithQuoter(client, hop.dexId, hop.tokenIn, hop.tokenOut, amountIn, hop.fee);
  if (quoted > 0n) return quoted;
  return quoteV3Local(client, hop, amountIn);
}

async function quoteV3Local(
  client: PublicClient,
  hop: SizedOpportunity['path']['hops'][number],
  amountIn: bigint,
): Promise<bigint> {
  if (hop.kind === 'slipstream') {
    const [slot0, liquidity, fee] = await Promise.all([
      client.readContract({ address: hop.pool, abi: slipstreamPoolAbi, functionName: 'slot0' }),
      client.readContract({ address: hop.pool, abi: slipstreamPoolAbi, functionName: 'liquidity' }),
      client.readContract({ address: hop.pool, abi: slipstreamPoolAbi, functionName: 'fee' }),
    ]);
    return quoteV3ExactIn({
      amountIn,
      sqrtPriceX96: slot0[0],
      liquidity,
      fee: Number(fee),
      zeroForOne: hop.zeroForOne,
    }).amountOut;
  }

  const abi = hop.dexId === 'pancakeswap-v3' ? pancakeV3PoolAbi : uniswapV3PoolAbi;
  const [slot0, liquidity] = await Promise.all([
    client.readContract({ address: hop.pool, abi, functionName: 'slot0' }),
    client.readContract({ address: hop.pool, abi, functionName: 'liquidity' }),
  ]);
  return quoteV3ExactIn({
    amountIn,
    sqrtPriceX96: slot0[0],
    liquidity,
    fee: hop.fee || 3000,
    zeroForOne: hop.zeroForOne,
  }).amountOut;
}

async function quoteWithQuoter(
  client: PublicClient,
  dexId: string,
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  fee: number,
): Promise<bigint> {
  const dex = DEX_BY_ID.get(dexId);
  if (!dex?.quoter || dex.kind === 'slipstream') return 0n;

  try {
    const result = await client.simulateContract({
      address: dex.quoter,
      abi: quoterV2Abi,
      functionName: 'quoteExactInputSingle',
      args: [
        {
          tokenIn,
          tokenOut,
          amountIn,
          fee,
          sqrtPriceLimitX96: 0n,
        },
      ],
    });
    return result.result[0];
  } catch {
    return 0n;
  }
}
