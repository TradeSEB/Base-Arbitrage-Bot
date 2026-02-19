use serde::{Deserialize, Serialize};
use std::str::FromStr;

/// Main configuration for the arbitrage bot
#[derive(Debug, Clone)]
pub struct Config {
    /// Solana RPC endpoint URL
    pub rpc_url: String,
    /// Wallet private key (base58 encoded)
    pub private_key: Option<String>,
    /// Wallet mnemonic phrase (alternative to private_key)
    pub mnemonic: Option<String>,
    /// Minimum profit threshold (as percentage, e.g., 0.3 for 0.3%)
    pub min_profit_percent: f64,
    /// Slippage tolerance in basis points (e.g., 50 = 0.5%)
    pub slippage_bps: u16,
    /// Token pairs to monitor (format: "TOKEN1-TOKEN2")
    pub pairs: Vec<String>,
    /// Polling interval in milliseconds
    pub poll_interval_ms: u64,
    /// Maximum compute units for transactions
    pub max_compute_units: u32,
    /// Priority fee multiplier (multiplies base priority fee)
    pub priority_fee_multiplier: f64,
    /// Dry run mode (simulate without executing)
    pub dry_run: bool,
    /// Enable Jito bundle support
    pub jito_enabled: bool,
    /// Jito tip amount in lamports (if jito_enabled)
    pub jito_tip_lamports: u64,
    /// Jito block engine URL (if jito_enabled)
    pub jito_block_engine_url: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            rpc_url: "https://api.mainnet-beta.solana.com".to_string(),
            private_key: None,
            mnemonic: None,
            min_profit_percent: 0.3,
            slippage_bps: 50,
            pairs: vec!["SOL-USDC".to_string(), "USDC-USDT".to_string()],
            poll_interval_ms: 500,
            max_compute_units: 1_400_000,
            priority_fee_multiplier: 1.5,
            dry_run: false,
            jito_enabled: false,
            jito_tip_lamports: 10_000,
            jito_block_engine_url: None,
        }
    }
}

impl Config {
    /// Load configuration from environment variables
    pub fn from_env() -> anyhow::Result<Self> {
        let mut config = Self::default();

        if let Ok(rpc_url) = std::env::var("RPC_URL") {
            config.rpc_url = rpc_url;
        }

        if let Ok(private_key) = std::env::var("PRIVATE_KEY_BASE58") {
            config.private_key = Some(private_key);
        }

        if let Ok(mnemonic) = std::env::var("MNEMONIC") {
            config.mnemonic = Some(mnemonic);
        }

        if let Ok(min_profit) = std::env::var("MIN_PROFIT_PERCENT") {
            config.min_profit_percent = f64::from_str(&min_profit)
                .map_err(|e| anyhow::anyhow!("Invalid MIN_PROFIT_PERCENT: {}", e))?;
        }

        if let Ok(slippage) = std::env::var("SLIPPAGE_BPS") {
            config.slippage_bps = u16::from_str(&slippage)
                .map_err(|e| anyhow::anyhow!("Invalid SLIPPAGE_BPS: {}", e))?;
        }

        if let Ok(pairs) = std::env::var("TOKEN_PAIRS") {
            config.pairs = pairs
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
        }

        if let Ok(interval) = std::env::var("POLL_INTERVAL_MS") {
            config.poll_interval_ms = u64::from_str(&interval)
                .map_err(|e| anyhow::anyhow!("Invalid POLL_INTERVAL_MS: {}", e))?;
        }

        if let Ok(compute_units) = std::env::var("MAX_COMPUTE_UNITS") {
            config.max_compute_units = u32::from_str(&compute_units)
                .map_err(|e| anyhow::anyhow!("Invalid MAX_COMPUTE_UNITS: {}", e))?;
        }

        if let Ok(multiplier) = std::env::var("PRIORITY_FEE_MULTIPLIER") {
            config.priority_fee_multiplier = f64::from_str(&multiplier)
                .map_err(|e| anyhow::anyhow!("Invalid PRIORITY_FEE_MULTIPLIER: {}", e))?;
        }

        if let Ok(dry_run) = std::env::var("DRY_RUN") {
            config.dry_run = dry_run.to_lowercase() == "true" || dry_run == "1";
        }

        if let Ok(jito_enabled) = std::env::var("JITO_ENABLED") {
            config.jito_enabled = jito_enabled.to_lowercase() == "true" || jito_enabled == "1";
        }

        if let Ok(tip) = std::env::var("JITO_TIP_LAMPORTS") {
            config.jito_tip_lamports = u64::from_str(&tip)
                .map_err(|e| anyhow::anyhow!("Invalid JITO_TIP_LAMPORTS: {}", e))?;
        }

        if let Ok(jito_url) = std::env::var("JITO_BLOCK_ENGINE_URL") {
            config.jito_block_engine_url = Some(jito_url);
        }

        Ok(config)
    }

    /// Apply CLI arguments to override config
    pub fn apply_cli_args(&mut self, args: &CliArgs) {
        if let Some(rpc_url) = &args.rpc_url {
            self.rpc_url = rpc_url.clone();
        }

        if let Some(min_profit) = args.min_profit {
            self.min_profit_percent = min_profit;
        }

        if let Some(slippage) = args.slippage {
            self.slippage_bps = slippage;
        }

        if !args.pairs.is_empty() {
            self.pairs = args.pairs.clone();
        }

        if let Some(interval) = args.poll_interval {
            self.poll_interval_ms = interval;
        }

        if args.dry_run {
            self.dry_run = true;
        }

        if args.jito {
            self.jito_enabled = true;
        }
    }
}

/// CLI arguments structure
#[derive(Debug, Clone, clap::Parser)]
#[command(name = "solana-arbitrage-bot")]
#[command(about = "A Solana arbitrage bot using Jupiter Aggregator v6 API")]
pub struct CliArgs {
    /// Solana RPC endpoint URL
    #[arg(long, env = "RPC_URL")]
    pub rpc_url: Option<String>,

    /// Minimum profit percentage (e.g., 0.5 for 0.5%)
    #[arg(long, default_value_t = 0.3)]
    pub min_profit: Option<f64>,

    /// Slippage tolerance in basis points (e.g., 50 = 0.5%)
    #[arg(long)]
    pub slippage: Option<u16>,

    /// Token pairs to monitor (comma-separated, format: SOL-USDC,USDC-USDT)
    #[arg(long, value_delimiter = ',')]
    pub pairs: Vec<String>,

    /// Polling interval in milliseconds
    #[arg(long)]
    pub poll_interval: Option<u64>,

    /// Enable dry-run mode (simulate without executing)
    #[arg(long)]
    pub dry_run: bool,

    /// Enable Jito bundle support
    #[arg(long)]
    pub jito: bool,

    /// Log level (trace, debug, info, warn, error)
    #[arg(long, default_value = "info")]
    pub log_level: String,
}
