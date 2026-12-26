import type { AppConfig } from '../config/env.js';
import type { SizedOpportunity } from '../types.js';
import { RiskRejectedError } from '../utils/errors.js';

export function assertOpportunityLimits(opportunity: SizedOpportunity, config: AppConfig, tradeUsd: number): void {
  if (opportunity.netProfitUsd < config.minProfitUsd) {
    throw new RiskRejectedError(
      `Net profit $${opportunity.netProfitUsd.toFixed(4)} below minimum $${config.minProfitUsd}`,
    );
  }
  if (opportunity.profitBps < config.minProfitBps) {
    throw new RiskRejectedError(`Profit ${opportunity.profitBps} bps below minimum ${config.minProfitBps}`);
  }
  if (tradeUsd > config.maxTradeUsd) {
    throw new RiskRejectedError(`Trade size $${tradeUsd.toFixed(2)} exceeds max $${config.maxTradeUsd}`);
  }
  if (opportunity.priceImpactBps > config.maxPriceImpactBps * opportunity.path.hops.length) {
    throw new RiskRejectedError(`Price impact ${opportunity.priceImpactBps} bps too high`);
  }
}

export function assertGasLimits(gasPriceWei: bigint, config: AppConfig): void {
  const max = BigInt(Math.floor(config.maxGasPriceGwei * 1e9));
  if (gasPriceWei > max) {
    throw new RiskRejectedError(`Gas price ${gasPriceWei} exceeds max ${max} wei`);
  }
}
