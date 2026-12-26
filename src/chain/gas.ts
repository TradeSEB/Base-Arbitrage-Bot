import { parseGwei, type PublicClient } from 'viem';
import type { AppConfig } from '../config/env.js';

export interface GasQuote {
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  gasPrice: bigint;
}

export async function quoteGas(client: PublicClient, config: AppConfig): Promise<GasQuote> {
  const fees = await client.estimateFeesPerGas();
  const maxPriorityFeePerGas =
    fees.maxPriorityFeePerGas && fees.maxPriorityFeePerGas > 0n
      ? fees.maxPriorityFeePerGas
      : parseGwei(config.maxPriorityFeeGwei.toString());
  const maxFeePerGas =
    fees.maxFeePerGas && fees.maxFeePerGas > 0n
      ? fees.maxFeePerGas
      : (await client.getGasPrice()) + maxPriorityFeePerGas;

  return {
    maxFeePerGas,
    maxPriorityFeePerGas,
    gasPrice: maxFeePerGas,
  };
}

export function estimateArbGas(hops: number, flash: boolean): bigint {
  const base = flash ? 180_000n : 90_000n;
  return base + BigInt(hops) * 130_000n;
}

export function gasCostWei(gasLimit: bigint, gasPrice: bigint): bigint {
  return gasLimit * gasPrice;
}
