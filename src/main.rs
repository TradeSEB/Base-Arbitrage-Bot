mod arbitrage;
mod config;
mod executor;
mod jupiter;
mod utils;
mod wallet;

use anyhow::{Context, Result};
use tokio::signal;
use tokio::time::{sleep, Duration};

use config::{CliArgs, Config};
use executor::TransactionExecutor;
use utils::init_logging;
use wallet::Wallet;

#[tokio::main]
async fn main() -> Result<()> {
    // Load environment variables from .env file
    dotenvy::dotenv().ok();

    // Parse CLI arguments
    let cli_args = CliArgs::parse();

    // Initialize logging
    init_logging(&cli_args.log_level)
        .context("Failed to initialize logging")?;

    log::info!("Starting Solana Arbitrage Bot");

    // Load configuration
    let mut config = Config::from_env().context("Failed to load configuration")?;
    config.apply_cli_args(&cli_args);

    log::info!("Configuration loaded:");
    log::info!("  RPC URL: {}", config.rpc_url);
    log::info!("  Min Profit: {:.2}%", config.min_profit_percent);
    log::info!("  Slippage: {} bps", config.slippage_bps);
    log::info!("  Pairs: {:?}", config.pairs);
    log::info!("  Poll Interval: {} ms", config.poll_interval_ms);
    log::info!("  Dry Run: {}", config.dry_run);
    log::info!("  Jito Enabled: {}", config.jito_enabled);

    // Load wallet
    let wallet = Wallet::from_config(&config)
        .context("Failed to load wallet")?;

    log::info!("Wallet loaded: {}", wallet.pubkey());

    // Check balance
    let executor = TransactionExecutor::new(
        config.rpc_url.clone(),
        wallet.clone(),
        config.clone(),
    );

    let balance = executor.get_balance().await?;
    log::info!("Wallet balance: {:.4} SOL", balance as f64 / 1_000_000_000.0);

    if balance < 10_000_000 {
        // Less than 0.01 SOL
        log::warn!("Low balance detected! Make sure you have enough SOL for fees.");
    }

    // Create arbitrage analyzer
    let analyzer = arbitrage::ArbitrageAnalyzer::new(config.clone());

    // Setup graceful shutdown
    let shutdown_signal = async {
        signal::ctrl_c()
            .await
            .expect("Failed to install CTRL+C signal handler");
        log::info!("Shutdown signal received");
    };

    // Main arbitrage loop
    let arbitrage_handle = tokio::spawn(async move {
        run_arbitrage_loop(analyzer, executor, config).await;
    });

    // Wait for shutdown signal or arbitrage loop completion
    tokio::select! {
        _ = shutdown_signal => {
            log::info!("Shutting down...");
            arbitrage_handle.abort();
        }
        _ = arbitrage_handle => {
            log::info!("Arbitrage loop completed");
        }
    }

    Ok(())
}

async fn run_arbitrage_loop(
    analyzer: arbitrage::ArbitrageAnalyzer,
    executor: TransactionExecutor,
    config: Config,
) {
    log::info!("Starting arbitrage monitoring loop");

    // Default input amount (0.1 SOL for testing)
    let input_amount = 100_000_000; // 0.1 SOL in lamports

    loop {
        for pair in &config.pairs {
            // Rate limiting between pairs
            utils::rate_limit_delay(config.poll_interval_ms).await;

            match analyzer.check_opportunity(pair, input_amount).await {
                Ok(Some(opportunity)) => {
                    log::info!(
                        "Arbitrage opportunity found for {}: {:.2}% profit",
                        opportunity.pair,
                        opportunity.estimated_profit_percent
                    );

                    // Estimate priority fee
                    let priority_fee = executor.estimate_priority_fee().await
                        .unwrap_or(1_000);

                    // Validate opportunity after fees
                    if !analyzer.validate_opportunity(&opportunity, priority_fee) {
                        log::warn!(
                            "Opportunity no longer profitable after fees: {}",
                            opportunity.pair
                        );
                        continue;
                    }

                    // Execute first swap (A -> B)
                    log::info!("Executing forward swap: {} -> {}", 
                        opportunity.input_mint, opportunity.output_mint);

                    let jupiter_client = jupiter::JupiterClient::new();
                    let wallet_pubkey = executor.wallet_pubkey();

                    match jupiter_client
                        .get_swap_transaction(
                            opportunity.forward_quote.clone(),
                            wallet_pubkey,
                            priority_fee,
                            true, // dynamic compute unit limit
                        )
                        .await
                    {
                        Ok(swap_response) => {
                            match executor.execute_swap(swap_response, priority_fee).await {
                                Ok(tx_sig) => {
                                    log::info!("Forward swap executed: {}", tx_sig);

                                    // Wait a bit before reverse swap
                                    sleep(Duration::from_millis(1000)).await;

                                    // Execute reverse swap (B -> A)
                                    log::info!("Executing reverse swap: {} -> {}",
                                        opportunity.output_mint, opportunity.input_mint);

                                    match jupiter_client
                                        .get_swap_transaction(
                                            opportunity.reverse_quote.clone(),
                                            wallet_pubkey,
                                            priority_fee,
                                            true,
                                        )
                                        .await
                                    {
                                        Ok(reverse_swap) => {
                                            match executor.execute_swap(reverse_swap, priority_fee).await {
                                                Ok(tx_sig) => {
                                                    log::info!(
                                                        "Reverse swap executed: {}. Arbitrage complete!",
                                                        tx_sig
                                                    );
                                                }
                                                Err(e) => {
                                                    log::error!("Reverse swap execution failed: {}", e);
                                                }
                                            }
                                        }
                                        Err(e) => {
                                            log::error!("Failed to get reverse swap transaction: {}", e);
                                        }
                                    }
                                }
                                Err(e) => {
                                    log::error!("Forward swap execution failed: {}", e);
                                }
                            }
                        }
                        Err(e) => {
                            log::error!("Failed to get forward swap transaction: {}", e);
                        }
                    }
                }
                Ok(None) => {
                    log::debug!("No arbitrage opportunity for {}", pair);
                }
                Err(e) => {
                    log::warn!("Error checking opportunity for {}: {}", pair, e);
                }
            }
        }

        // Small delay between full cycles
        sleep(Duration::from_millis(100)).await;
    }
}
