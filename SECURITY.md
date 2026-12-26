# Security

This bot can move funds when live trading is enabled. Treat the runtime like a hot wallet.

## Defaults

- `DRY_RUN=true`
- `LIVE_TRADING=false`
- Private keys are redacted from logs
- `.env` is gitignored

## Operator checklist

- Use a dedicated executor owner key with only the ETH needed for gas
- Prefer flash-loan mode so the bot does not hold inventory
- Keep `MAX_TRADE_USD`, daily loss, and gas ceilings conservative
- Deploy `FlashArbExecutor` yourself and verify constructor addresses on Basescan
- Do not reuse a personal wallet key
- Rotate the key if the host or `.env` is exposed

## Reporting

If you find a vulnerability in this repository, do not open a public issue with exploit details. Contact the repository owner privately.
