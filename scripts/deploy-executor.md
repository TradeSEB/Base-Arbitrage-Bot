# Deploy FlashArbExecutor

The executor is a Foundry contract. Deployment is optional for dry-run scanning.

```bash
# After installing Foundry separately:
forge create contracts/FlashArbExecutor.sol:FlashArbExecutor \
  --rpc-url "$RPC_URL" \
  --private-key "$PRIVATE_KEY" \
  --constructor-args 0xA238Dd80C259a72e81d7e4664a9801593F98d1c5 0xBA12222222228d8Ba445958a75a0704d566BF2C8
```

Constructor args:

1. Aave V3 Pool on Base: `0xA238Dd80C259a72e81d7e4664a9801593F98d1c5`
2. Balancer Vault: `0xBA12222222228d8Ba445958a75a0704d566BF2C8`

Then set `EXECUTOR_ADDRESS` in `.env`.

Live trading also requires:

- `DRY_RUN=false`
- `LIVE_TRADING=true`
- `PRIVATE_KEY` of the executor owner
- Token approvals only if `USE_FLASHLOAN=false` (inventory mode)
