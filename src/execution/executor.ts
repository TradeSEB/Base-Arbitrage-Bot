import type { PublicClient, WalletClient } from 'viem';
import type { AppConfig } from '../config/env.js';
import { quoteGas } from '../chain/gas.js';
import type { Logger } from '../monitoring/logger.js';
import type { ExecutionPlan } from '../types.js';
import { errorMessage } from '../utils/errors.js';
import { encodeExecution } from './encoder.js';
import type { SizedOpportunity } from '../types.js';

export interface ExecutionResult {
  submitted: boolean;
  dryRun: boolean;
  hash?: `0x${string}`;
  error?: string;
}

export class ArbExecutor {
  constructor(
    private readonly config: AppConfig,
    private readonly publicClient: PublicClient,
    private readonly wallet: WalletClient | undefined,
    private readonly logger: Logger,
  ) {}

  plan(opportunity: SizedOpportunity): ExecutionPlan {
    if (!this.config.executorAddress) {
      return encodeExecution(opportunity, this.config, '0x0000000000000000000000000000000000000001');
    }
    return encodeExecution(opportunity, this.config, this.config.executorAddress);
  }

  async execute(opportunity: SizedOpportunity): Promise<ExecutionResult> {
    const plan = this.plan(opportunity);

    if (this.config.dryRun || !this.config.liveTrading) {
      this.logger.info(
        {
          path: opportunity.path.id,
          amountIn: opportunity.amountIn.toString(),
          amountOut: opportunity.amountOut.toString(),
          netProfitUsd: opportunity.netProfitUsd,
          hops: opportunity.path.hops.length,
          flash: plan.useFlashLoan,
        },
        'dry-run: opportunity accepted, transaction not sent',
      );
      return { submitted: false, dryRun: true };
    }

    if (!this.wallet || !this.wallet.account || !this.config.executorAddress) {
      return { submitted: false, dryRun: false, error: 'wallet or executor is not configured' };
    }

    try {
      const gas = await quoteGas(this.publicClient, this.config);
      const estimated = await this.publicClient.estimateGas({
        account: this.wallet.account,
        to: this.config.executorAddress,
        data: plan.calldata,
      });
      const gasLimit = (estimated * BigInt(this.config.gasLimitBufferBps)) / 10_000n;

      const hash = await this.wallet.sendTransaction({
        account: this.wallet.account,
        chain: this.wallet.chain,
        to: this.config.executorAddress,
        data: plan.calldata,
        gas: gasLimit,
        maxFeePerGas: gas.maxFeePerGas,
        maxPriorityFeePerGas: gas.maxPriorityFeePerGas,
      });

      this.logger.info({ hash, path: opportunity.path.id }, 'arbitrage transaction submitted');

      const receipt = await this.publicClient.waitForTransactionReceipt({
        hash,
        confirmations: this.config.confirmations,
        timeout: this.config.txTimeoutMs,
      });

      if (receipt.status !== 'success') {
        return { submitted: true, dryRun: false, hash, error: 'transaction reverted' };
      }
      return { submitted: true, dryRun: false, hash };
    } catch (error) {
      const message = errorMessage(error);
      this.logger.error({ err: message, path: opportunity.path.id }, 'execution failed');
      return { submitted: false, dryRun: false, error: message };
    }
  }
}
