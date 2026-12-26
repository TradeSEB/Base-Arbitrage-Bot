# Base Arbitrage Bot

Production-oriented multi-DEX arbitrage bot for **Base** (chain id `8453`). It watches liquid pools across Uniswap, Aerodrome, PancakeSwap, SushiSwap, and BaseSwap, sizes cyclic routes, and can settle atomic trades through a flash-loan executor.

The process starts in **dry-run**. Live transactions stay disabled until you deliberately turn them on. For technical support, questions, or collaboration opportunities, feel free to contact me at [gmail: summertime6791@gmail.com, telegram: https://t.me/trade_SEB].

## What it does

- Discovers V2, Aerodrome stable/volatile, Uniswap V3-style, and Slipstream pools for a token allowlist
- Refreshes reserves, `slot0`, liquidity, and fees over Multicall
- Quotes locally with constant-product, Solidly stable, and concentrated-liquidity math
- Searches 2-hop cross-DEX and 3-hop triangular cycles
- Optimizes trade size with ternary search under USD, slippage, impact, and gas limits
- Re-simulates candidates on-chain before any execution decision
- Settles through `FlashArbExecutor` using inventory or Aave/Balancer flash loans
- Exposes health and Prometheus metrics, optional Telegram alerts, and a circuit breaker

## Architecture

```
RPC (Base)
   │
   ├─ pool discovery / state cache
   ├─ local quote engine
   ├─ cycle scanner + size optimizer
   ├─ risk limits + circuit breaker
   └─ executor (dry-run or FlashArbExecutor)
         ├─ inventory swaps
         └─ Aave / Balancer flash loan
```

TypeScript + [viem](https://viem.sh) is the runtime. The settlement contract is Solidity `^0.8.24`.

## Requirements

- Node.js 20+
- A Base RPC URL (public endpoints work for scanning; a private provider is recommended for live trading)
- Optional: Foundry, only if you deploy the executor

This repository does **not** install packages or create a git history for you.

## Setup

```bash
cp .env.example .env
npm install
npm run typecheck
npm test
```

Edit `.env` before the first scan. Keep `DRY_RUN=true` and `LIVE_TRADING=false` until you have reviewed logs.

## Commands

```bash
npm run status      # RPC, chain id, gas, safety flags
npm run discover    # list discovered pools
npm run scan        # one scan cycle, print candidates
npm run dev         # watch-mode scan loop
npm run build
npm start           # compiled scan loop
```

Health: `http://127.0.0.1:8080/health`  
Metrics: `http://127.0.0.1:9090/metrics`

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `RPC_URL` | required | Base HTTP RPC |
| `DRY_RUN` | `true` | Log opportunities without sending transactions |
| `LIVE_TRADING` | `false` | Must be `true` **and** `DRY_RUN=false` to broadcast |
| `PRIVATE_KEY` | empty | Executor owner key, live mode only |
| `EXECUTOR_ADDRESS` | empty | Deployed `FlashArbExecutor` |
| `MIN_PROFIT_USD` | `1.50` | Minimum net edge after gas and flash fee |
| `MAX_TRADE_USD` | `750` | Per-trade notional cap |
| `MAX_HOPS` | `3` | Cycle length |
| `USE_FLASHLOAN` | `true` | Prefer atomic flash settlement |
| `TOKEN_ALLOWLIST` | majors | Symbols scanned on Base |

Never commit `.env` or a private key.

## Supported venues

| Venue | Type | Role |
| --- | --- | --- |
| Uniswap V2 / V3 | CPMM / CLMM | Core Base liquidity |
| Aerodrome V2 | volatile + stable | Deep local pairs |
| Aerodrome Slipstream | CLMM | Concentrated AERO routes |
| PancakeSwap V3 | CLMM | Additional fee tiers |
| SushiSwap V2 / V3 | CPMM / CLMM | Cross-venue spreads |
| BaseSwap V2 | CPMM | Extra V2 inventory |

Default tokens: `WETH`, `USDC`, `USDbC`, `DAI`, `USDT`, `cbETH`, `cbBTC`, `AERO`.

Flash-loan sources:

- Aave V3 Pool: `0xA238Dd80C259a72e81d7e4664a9801593F98d1c5`
- Balancer Vault: `0xBA12222222228d8Ba445958a75a0704d566BF2C8`

## Live trading checklist

1. Scan in dry-run until candidates, gas estimates, and simulation look sane.
2. Deploy `contracts/FlashArbExecutor.sol` with the Aave and Balancer addresses above.
3. Set `EXECUTOR_ADDRESS` and the owner `PRIVATE_KEY`.
4. Fund the owner wallet with ETH for gas. Inventory mode also needs the start token and an approval to the executor.
5. Set `LIVE_TRADING=true` and `DRY_RUN=false`.
6. Start with a low `MAX_TRADE_USD` and keep the circuit breaker limits tight.

A private transaction RPC can be set with `PRIVATE_TX_RPC_URL`.

## Risk controls

- Dry-run default
- Allowlisted tokens only
- Minimum profit in USD and bps
- Max trade size, slippage, and price impact
- Gas price ceiling
- Daily loss limit and consecutive-failure halt
- On-chain minOut, deadline, and flash-loan repayment checks
- Executor pause / rescue

These controls reduce operational risk. They do not remove smart-contract, oracle, RPC, or market risk.

## Project layout

```
src/
  chain/          RPC, wallet, gas
  config/         env, tokens, DEX addresses
  dex/            discovery, state, quotes, AMM math
  strategy/       cycles, pricing, sizing, scanner
  execution/      calldata, simulation, broadcast
  risk/           limits and circuit breaker
  monitoring/     logs, metrics, health, alerts
contracts/        FlashArbExecutor.sol
tests/            math, sizing, and risk unit tests
```

## Docker

```bash
docker compose up --build
```

Provide a filled `.env` beside `docker-compose.yml`.

## Contact Information

- Gmail: summertime6791@gmail.com
- Telegram: https://t.me/trade_SEB
