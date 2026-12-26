import {
  createPublicClient,
  fallback,
  http,
  type PublicClient,
} from 'viem';
import { base } from 'viem/chains';
import type { AppConfig } from '../config/env.js';
import { BASE_CHAIN_ID, MULTICALL3 } from '../config/addresses.js';
import { RpcError } from '../utils/errors.js';

export function createRpcClient(config: AppConfig): PublicClient {
  const urls = [config.rpcUrl, ...config.rpcFallbacks];
  const transports = urls.map((url) =>
    http(url, {
      timeout: 12_000,
      retryCount: 2,
      retryDelay: 250,
    }),
  );

  return createPublicClient({
    chain: {
      ...base,
      contracts: {
        ...base.contracts,
        multicall3: { address: MULTICALL3 },
      },
    },
    transport: transports.length === 1 ? transports[0]! : fallback(transports, { rank: false }),
    batch: { multicall: true },
  });
}

export async function assertBaseChain(client: PublicClient): Promise<bigint> {
  const [chainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  if (chainId !== BASE_CHAIN_ID) {
    throw new RpcError(`Connected RPC is chain ${chainId}, expected Base ${BASE_CHAIN_ID}`);
  }
  return blockNumber;
}
