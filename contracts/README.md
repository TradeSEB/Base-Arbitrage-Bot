# Contracts

`FlashArbExecutor.sol` is the on-chain settlement contract for this bot.

## Behavior

- Owner-only execution
- Inventory mode: pull start token, swap hop-by-hop, return proceeds
- Flash mode: Aave V3 `flashLoanSimple` or Balancer V2 `flashLoan`
- Direct pool swaps (V2, Aerodrome, Uniswap V3-style, Slipstream)
- Reverts unless final balance covers repayment, minOut, and a positive remainder
- Pause and token rescue for the owner

## Deploy

See `scripts/deploy-executor.md`. Dry-run scanning does not require a deployed executor.
