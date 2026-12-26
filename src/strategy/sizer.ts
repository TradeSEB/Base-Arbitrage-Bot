import type { AppConfig } from '../config/env.js';
import { requireToken } from '../config/tokens.js';
import { quotePath } from '../dex/quote.js';
import type { ArbPath, PoolState, SizedOpportunity } from '../types.js';
import { fromUnit, maxBig, minBig } from '../utils/bigint.js';
import type { PriceOracle } from './pricing.js';

export interface SizeContext {
  config: AppConfig;
  pools: Map<string, PoolState>;
  oracle: PriceOracle;
  gasCostWei: bigint;
  flashFeeBps: number;
  ethUsd: number;
  blockNumber: bigint;
}

function flashFee(amount: bigint, bps: number): bigint {
  return (amount * BigInt(bps)) / 10_000n;
}

export function evaluatePath(
  path: ArbPath,
  amountIn: bigint,
  ctx: SizeContext,
): SizedOpportunity | undefined {
  if (amountIn <= 0n) return undefined;
  const quoted = quotePath(
    ctx.pools,
    path.hops.map((hop) => ({ pool: hop.pool, tokenIn: hop.tokenIn, tokenOut: hop.tokenOut })),
    amountIn,
  );
  if (quoted.amountOut <= amountIn) return undefined;

  const fee = ctx.config.useFlashLoan ? flashFee(amountIn, ctx.flashFeeBps) : 0n;
  const gross = quoted.amountOut - amountIn;
  const startUsd = ctx.oracle.usdPrice(path.startToken);
  if (startUsd <= 0) return undefined;

  const gasUsd = (Number(ctx.gasCostWei) / 1e18) * ctx.ethUsd;
  const decimals = requireToken(path.startToken).decimals;
  const gasInStart = startUsd > 0 ? fromUnit(gasUsd / startUsd, decimals) : 0n;

  const net = quoted.amountOut - amountIn - fee - gasInStart;
  const netUsd =
    net >= 0n
      ? ctx.oracle.toUsd(path.startToken, net)
      : -ctx.oracle.toUsd(path.startToken, -net);
  const profitBps = Number((gross * 10_000n) / amountIn);

  return {
    path,
    amountIn,
    amountOut: quoted.amountOut,
    grossProfit: gross,
    gasCostWei: ctx.gasCostWei,
    flashFee: fee,
    netProfitWei: net,
    netProfitUsd: netUsd,
    profitBps,
    priceImpactBps: quoted.impactBps,
    blockNumber: ctx.blockNumber,
  };
}

export function optimizeSize(path: ArbPath, ctx: SizeContext): SizedOpportunity | undefined {
  const maxAmount = ctx.oracle.fromUsd(path.startToken, ctx.config.maxTradeUsd);
  const minAmount = ctx.oracle.fromUsd(path.startToken, Math.max(5, ctx.config.minProfitUsd * 4));
  if (maxAmount <= 0n) return undefined;

  let lo = maxBig(minAmount, 1n);
  let hi = maxAmount;
  let best: SizedOpportunity | undefined;

  for (let i = 0; i < 28; i += 1) {
    if (hi <= lo) break;
    const m1 = lo + (hi - lo) / 3n;
    const m2 = hi - (hi - lo) / 3n;
    const e1 = evaluatePath(path, m1, ctx);
    const e2 = evaluatePath(path, m2, ctx);
    const p1 = e1?.netProfitWei ?? -1n;
    const p2 = e2?.netProfitWei ?? -1n;
    if (p1 < p2) lo = m1;
    else hi = m2;
    const candidate = p1 > p2 ? e1 : e2;
    if (candidate && (!best || candidate.netProfitWei > best.netProfitWei)) {
      best = candidate;
    }
  }

  const edge = evaluatePath(path, minBig(hi, maxAmount), ctx);
  if (edge && (!best || edge.netProfitWei > best.netProfitWei)) best = edge;
  return best;
}
