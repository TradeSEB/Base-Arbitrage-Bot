import { encodeFunctionData, type Address, type Hex } from 'viem';
import { flashArbExecutorAbi } from '../abi/executor.js';
import type { AppConfig } from '../config/env.js';
import type { DexKind, ExecutionPlan, FlashLoanProvider, SizedOpportunity } from '../types.js';
import { applySlippage } from '../utils/bigint.js';

const KIND: Record<DexKind, number> = {
  v2: 0,
  aerodrome: 1,
  v3: 2,
  slipstream: 3,
};

const PROVIDER: Record<FlashLoanProvider, number> = {
  none: 0,
  aave: 1,
  balancer: 2,
};

export function encodeExecution(
  opportunity: SizedOpportunity,
  config: AppConfig,
  executor: Address,
): ExecutionPlan {
  const minAmountOut = applySlippage(opportunity.amountOut, config.maxSlippageBps);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + config.deadlineSeconds);
  const hops = opportunity.path.hops.map((hop) => ({
    kind: KIND[hop.kind],
    pool: hop.pool,
    tokenIn: hop.tokenIn,
    tokenOut: hop.tokenOut,
    fee: hop.fee,
    zeroForOne: hop.zeroForOne,
  }));

  const params = {
    startToken: opportunity.path.startToken,
    amountIn: opportunity.amountIn,
    minAmountOut,
    deadline,
    hops,
  };

  const useFlashLoan = config.useFlashLoan;
  const calldata: Hex = useFlashLoan
    ? encodeFunctionData({
        abi: flashArbExecutorAbi,
        functionName: 'executeFlash',
        args: [PROVIDER[config.flashLoanProvider], params],
      })
    : encodeFunctionData({
        abi: flashArbExecutorAbi,
        functionName: 'executeInventory',
        args: [params],
      });

  void executor;
  return {
    opportunity,
    minAmountOut,
    deadline,
    useFlashLoan,
    flashLoanProvider: useFlashLoan ? config.flashLoanProvider : 'none',
    calldata,
  };
}
