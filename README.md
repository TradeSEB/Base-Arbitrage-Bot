# Solana Arbitrage Bot

![Rust](https://img.shields.io/badge/rust-1.70+-orange.svg)
![Solana](https://img.shields.io/badge/solana-1.18-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)

A production-ready, open-source Solana arbitrage bot that detects and executes profitable arbitrage opportunities using the Jupiter Aggregator v6 API for optimal routing and swap execution.

## ⚠️ Disclaimer

**For educational and simulation use only. Trading involves significant risk. This software is provided as-is with no warranties. Use at your own risk. No financial advice is provided.**

## Features

- 🔄 **Round-trip Arbitrage Detection**: Automatically detects profitable arbitrage opportunities across token pairs
- 🚀 **Jupiter v6 Integration**: Uses Jupiter Aggregator v6 API for optimal swap routing
- 💰 **Profit Calculation**: Calculates net profit after fees, slippage, and priority fees
- 🛡️ **Safety Features**:
  - Dry-run mode for testing without executing transactions
  - Configurable slippage tolerance
  - Dynamic priority fee estimation
  - Compute unit limits
  - Rate limiting to avoid API bans
- 🔐 **Secure Wallet Management**: Supports both base58 private keys and BIP39 mnemonics
- 📊 **Comprehensive Logging**: Detailed logging at multiple levels (trace, debug, info, warn, error)
- ⚡ **Async & Performant**: Built with Tokio for high-performance async operations
- 🎯 **Configurable**: Extensive configuration via environment variables and CLI arguments
- 🔄 **Graceful Shutdown**: Handles Ctrl+C signals for clean shutdown

## Installation

### Prerequisites

- Rust 1.70 or later ([Install Rust](https://www.rust-lang.org/tools/install))
- A Solana wallet with some SOL for transaction fees
- A reliable Solana RPC endpoint (recommended: Helius, QuickNode, or similar)

### Build from Source

```bash
# Clone the repository
git clone https://github.com/yourusername/solana-arbitrage-bot.git
cd solana-arbitrage-bot

# Build in release mode
cargo build --release

# The binary will be at: target/release/solana-arbitrage-bot
```

## Configuration

### Environment Variables

Create a `.env` file in the project root (see `.env.example` for template):

```bash
# Required: Solana RPC endpoint
RPC_URL=https://api.mainnet-beta.solana.com

# Required: Wallet (choose one)
PRIVATE_KEY_BASE58=your_base58_private_key_here
# OR
MNEMONIC=word1 word2 word3 ... word12

# Trading Configuration
MIN_PROFIT_PERCENT=0.3          # Minimum profit threshold (0.3 = 0.3%)
SLIPPAGE_BPS=50                 # Slippage tolerance in basis points (50 = 0.5%)
TOKEN_PAIRS=SOL-USDC,USDC-USDT  # Comma-separated token pairs

# Polling Configuration
POLL_INTERVAL_MS=500            # Delay between API calls (milliseconds)

# Transaction Configuration
MAX_COMPUTE_UNITS=1400000       # Maximum compute units per transaction
PRIORITY_FEE_MULTIPLIER=1.5     # Multiplier for base priority fee

# Execution Mode
DRY_RUN=true                    # Set to false to execute real transactions

# Optional: Jito Configuration
JITO_ENABLED=false
JITO_TIP_LAMPORTS=10000
JITO_BLOCK_ENGINE_URL=https://mainnet.block-engine.jito.wtf
```

### CLI Arguments

You can override environment variables using CLI arguments:

```bash
# Run with custom minimum profit threshold
./target/release/solana-arbitrage-bot --min-profit 0.5

# Enable dry-run mode
./target/release/solana-arbitrage-bot --dry-run

# Specify custom token pairs
./target/release/solana-arbitrage-bot --pairs SOL-USDC,USDC-USDT,USDT-SOL

# Set custom RPC URL
./target/release/solana-arbitrage-bot --rpc-url https://your-rpc-endpoint.com

# Enable Jito bundle support
./target/release/solana-arbitrage-bot --jito

# Set log level
./target/release/solana-arbitrage-bot --log-level debug
```

## Usage

### Basic Usage

1. **Set up your `.env` file** with your RPC URL and wallet credentials
2. **Start with dry-run mode** to test:
   ```bash
   ./target/release/solana-arbitrage-bot --dry-run
   ```
3. **Monitor the logs** to see arbitrage opportunities being detected
4. **Once confident, disable dry-run**:
   ```bash
   ./target/release/solana-arbitrage-bot
   ```

### Example Output

```
[INFO] Starting Solana Arbitrage Bot
[INFO] Configuration loaded:
[INFO]   RPC URL: https://api.mainnet-beta.solana.com
[INFO]   Min Profit: 0.30%
[INFO]   Slippage: 50 bps
[INFO]   Pairs: ["SOL-USDC", "USDC-USDT"]
[INFO]   Poll Interval: 500 ms
[INFO]   Dry Run: true
[INFO] Wallet loaded: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU
[INFO] Wallet balance: 0.5000 SOL
[INFO] Starting arbitrage monitoring loop
[DEBUG] Checking arbitrage for SOL -> USDC -> SOL
[INFO] Arbitrage check for SOL-USDC: Input=100000000, Final=100150000, Profit=150000 lamports (0.15%)
[DEBUG] No arbitrage opportunity for SOL-USDC
[INFO] Arbitrage opportunity found for USDC-USDT: 0.45% profit
[INFO] [DRY RUN] Would execute swap transaction
```

## Architecture

### Project Structure

```
solana-arbitrage-bot/
├── src/
│   ├── main.rs          # CLI entrypoint and main loop
│   ├── config.rs        # Configuration management
│   ├── wallet.rs        # Wallet/keypair loading and signing
│   ├── jupiter.rs       # Jupiter API client
│   ├── arbitrage.rs     # Arbitrage opportunity detection
│   ├── executor.rs      # Transaction execution with retries
│   └── utils.rs         # Helper functions
├── Cargo.toml           # Dependencies and project metadata
├── .env.example         # Environment variable template
├── .gitignore          # Git ignore rules
└── README.md           # This file
```

### How It Works

1. **Quote Polling**: Continuously polls Jupiter v6 quote API for configured token pairs
2. **Opportunity Detection**: For each pair (A-B), simulates round-trip arbitrage:
   - Gets quote for A → B
   - Gets quote for B → A using the output from step 1
   - Calculates net profit after fees
3. **Profit Validation**: Checks if profit exceeds minimum threshold and accounts for:
   - Transaction fees
   - Priority fees
   - Slippage
   - Jupiter platform fees
4. **Execution**: If profitable:
   - Requests swap transaction from Jupiter
   - Signs transaction with wallet
   - Sends transaction with retry logic
   - Waits for confirmation
5. **Rate Limiting**: Implements delays between API calls to avoid rate limits

### Key Components

- **ArbitrageAnalyzer**: Detects arbitrage opportunities by comparing round-trip quotes
- **JupiterClient**: Handles all interactions with Jupiter v6 API
- **TransactionExecutor**: Manages transaction signing, sending, and confirmation
- **Wallet**: Secure keypair management with support for multiple formats

## Safety Considerations

1. **Always test in dry-run mode first**
2. **Start with small amounts** to verify behavior
3. **Use a dedicated wallet** with limited funds
4. **Monitor logs closely** during initial runs
5. **Set appropriate slippage tolerance** based on market conditions
6. **Use reliable RPC endpoints** to avoid transaction failures
7. **Be aware of gas fees** - they can eat into profits on small opportunities

## Troubleshooting

### Common Issues

**"Failed to load wallet"**
- Ensure `PRIVATE_KEY_BASE58` or `MNEMONIC` is set correctly
- Check that private key is valid base58 encoding
- Verify mnemonic phrase is 12 or 24 words

**"Jupiter API error"**
- Check your internet connection
- Verify Jupiter API is accessible
- Reduce polling frequency if hitting rate limits

**"Transaction failed"**
- Ensure sufficient SOL balance for fees
- Check RPC endpoint is working
- Verify slippage tolerance is appropriate
- Try increasing priority fee multiplier

**"No arbitrage opportunities found"**
- This is normal - arbitrage opportunities are rare
- Try adjusting `MIN_PROFIT_PERCENT` lower (but be careful of fees)
- Check different token pairs
- Market conditions may not have opportunities

## Development

### Running Tests

```bash
cargo test
```

### Building for Development

```bash
cargo build
```

### Code Formatting

```bash
cargo fmt
```

### Linting

```bash
cargo clippy
```

## Support

- Telegram: https://t.me/trade_SEB
- Twitter: https://x.com/TradeSEB_
