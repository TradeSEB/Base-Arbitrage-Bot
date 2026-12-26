import { createWalletClient, http, type WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import type { AppConfig } from '../config/env.js';

export function createTradingWallet(config: AppConfig): WalletClient | undefined {
  if (!config.privateKey) return undefined;
  const account = privateKeyToAccount(config.privateKey);
  const rpc = config.privateTxRpcUrl ?? config.rpcUrl;
  return createWalletClient({
    account,
    chain: base,
    transport: http(rpc, { timeout: 20_000, retryCount: 1 }),
  });
}
