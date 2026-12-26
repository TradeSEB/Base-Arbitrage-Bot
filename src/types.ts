import type { Address, Hex } from 'viem';

export type DexKind = 'v2' | 'v3' | 'aerodrome' | 'slipstream';

export type FlashLoanProvider = 'aave' | 'balancer' | 'none';

export interface TokenInfo {
  symbol: string;
  name: string;
  address: Address;
  decimals: number;
  stable: boolean;
}

export interface DexConfig {
  id: string;
  name: string;
  kind: DexKind;
  factory: Address;
  router?: Address;
  quoter?: Address;
  feeBps?: number;
  v3Fees?: number[];
  tickSpacings?: number[];
  enabled: boolean;
}

export interface V2PoolState {
  kind: 'v2';
  dexId: string;
  address: Address;
  token0: Address;
  token1: Address;
  reserve0: bigint;
  reserve1: bigint;
  feeBps: number;
  blockNumber: bigint;
}

export interface AerodromePoolState {
  kind: 'aerodrome';
  dexId: string;
  address: Address;
  token0: Address;
  token1: Address;
  reserve0: bigint;
  reserve1: bigint;
  decimals0: number;
  decimals1: number;
  stable: boolean;
  feeBps: number;
  blockNumber: bigint;
}

export interface V3PoolState {
  kind: 'v3' | 'slipstream';
  dexId: string;
  address: Address;
  token0: Address;
  token1: Address;
  sqrtPriceX96: bigint;
  liquidity: bigint;
  tick: number;
  fee: number;
  tickSpacing: number;
  blockNumber: bigint;
}

export type PoolState = V2PoolState | AerodromePoolState | V3PoolState;

export interface PoolRef {
  dexId: string;
  kind: DexKind;
  address: Address;
  token0: Address;
  token1: Address;
  fee?: number;
  tickSpacing?: number;
  stable?: boolean;
}

export interface QuoteRequest {
  pool: PoolState;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
}

export interface QuoteResult {
  amountIn: bigint;
  amountOut: bigint;
  feeAmount: bigint;
  priceImpactBps: number;
  sqrtPriceX96After?: bigint;
}

export interface Hop {
  dexId: string;
  kind: DexKind;
  pool: Address;
  tokenIn: Address;
  tokenOut: Address;
  fee: number;
  tickSpacing: number;
  stable: boolean;
  zeroForOne: boolean;
}

export interface ArbPath {
  id: string;
  startToken: Address;
  hops: Hop[];
  venues: string[];
}

export interface SizedOpportunity {
  path: ArbPath;
  amountIn: bigint;
  amountOut: bigint;
  grossProfit: bigint;
  gasCostWei: bigint;
  flashFee: bigint;
  netProfitWei: bigint;
  netProfitUsd: number;
  profitBps: number;
  priceImpactBps: number;
  blockNumber: bigint;
}

export interface ExecutionPlan {
  opportunity: SizedOpportunity;
  minAmountOut: bigint;
  deadline: bigint;
  useFlashLoan: boolean;
  flashLoanProvider: FlashLoanProvider;
  calldata: Hex;
}

export interface BotStats {
  scans: number;
  opportunities: number;
  simulations: number;
  executions: number;
  successes: number;
  failures: number;
  dryRuns: number;
  lastScanAt?: number;
  lastOpportunityAt?: number;
  realizedPnlUsd: number;
}
