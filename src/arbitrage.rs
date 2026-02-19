use anyhow::{Context, Result};
use rust_decimal::Decimal;
use std::str::FromStr;

use crate::config::Config;
use crate::jupiter::{JupiterClient, QuoteResponse};

/// Arbitrage opportunity analyzer
pub struct ArbitrageAnalyzer {
    jupiter: JupiterClient,
    config: Config,
}

#[derive(Debug, Clone)]
pub struct ArbitrageOpportunity {
    pub pair: String,
    pub input_mint: String,
    pub output_mint: String,
    pub input_amount: u64,
    pub forward_quote: QuoteResponse,
    pub reverse_quote: QuoteResponse,
    pub estimated_profit_percent: f64,
    pub estimated_profit_lamports: u64,
}

impl ArbitrageAnalyzer {
    pub fn new(config: Config) -> Self {
        Self {
            jupiter: JupiterClient::new(),
            config,
        }
    }

    /// Check for arbitrage opportunity in a token pair
    /// For a pair A-B, we check: A -> B -> A (round trip)
    pub async fn check_opportunity(
        &self,
        pair: &str,
        input_amount: u64,
    ) -> Result<Option<ArbitrageOpportunity>> {
        let (token_a, token_b) = self.parse_pair(pair)?;

        log::debug!("Checking arbitrage for {} -> {} -> {}", token_a, token_b, token_a);

        // Get quote for A -> B
        let forward_quote = self
            .jupiter
            .get_quote(
                &token_a,
                &token_b,
                input_amount,
                self.config.slippage_bps,
            )
            .await
            .context("Failed to get forward quote")?;

        let out_amount = u64::from_str(&forward_quote.out_amount)
            .context("Failed to parse forward quote out_amount")?;

        // Get quote for B -> A (reverse)
        let reverse_quote = self
            .jupiter
            .get_quote(
                &token_b,
                &token_a,
                out_amount,
                self.config.slippage_bps,
            )
            .await
            .context("Failed to get reverse quote")?;

        let final_amount = u64::from_str(&reverse_quote.out_amount)
            .context("Failed to parse reverse quote out_amount")?;

        // Calculate profit
        let profit_lamports = final_amount.saturating_sub(input_amount);
        let profit_percent = if input_amount > 0 {
            (profit_lamports as f64 / input_amount as f64) * 100.0
        } else {
            0.0
        };

        log::info!(
            "Arbitrage check for {}: Input={}, Final={}, Profit={} lamports ({:.2}%)",
            pair,
            input_amount,
            final_amount,
            profit_lamports,
            profit_percent
        );

        // Check if profit exceeds threshold
        if profit_percent >= self.config.min_profit_percent {
            log::info!(
                "Arbitrage opportunity found! {}: {:.2}% profit",
                pair,
                profit_percent
            );

            Ok(Some(ArbitrageOpportunity {
                pair: pair.to_string(),
                input_mint: token_a.clone(),
                output_mint: token_b.clone(),
                input_amount,
                forward_quote,
                reverse_quote,
                estimated_profit_percent: profit_percent,
                estimated_profit_lamports: profit_lamports,
            }))
        } else {
            Ok(None)
        }
    }

    /// Check for cross-DEX arbitrage (A -> B on one route, B -> A on another)
    /// This is a simplified version - in production, you'd check multiple routes
    pub async fn check_cross_dex_opportunity(
        &self,
        token_a: &str,
        token_b: &str,
        input_amount: u64,
    ) -> Result<Option<ArbitrageOpportunity>> {
        // Similar to check_opportunity but could be extended to check
        // multiple DEX routes and find the best combination
        self.check_opportunity(&format!("{}-{}", token_a, token_b), input_amount)
            .await
    }

    /// Parse token pair string (e.g., "SOL-USDC" -> ("So111...", "EPjFW..."))
    fn parse_pair(&self, pair: &str) -> Result<(String, String)> {
        let parts: Vec<&str> = pair.split('-').collect();
        if parts.len() != 2 {
            anyhow::bail!("Invalid pair format: {}. Expected format: TOKEN1-TOKEN2", pair);
        }

        let token_a = JupiterClient::parse_mint(parts[0].trim())?;
        let token_b = JupiterClient::parse_mint(parts[1].trim())?;

        Ok((token_a, token_b))
    }

    /// Calculate total fees for a round-trip arbitrage
    /// This includes Jupiter fees, priority fees, and network fees
    pub fn estimate_total_fees(
        &self,
        opportunity: &ArbitrageOpportunity,
        priority_fee_lamports: u64,
    ) -> u64 {
        // Estimate transaction fees (2 transactions for round trip)
        let transaction_fee = 5_000 * 2; // Base fee per transaction
        let priority_fees = priority_fee_lamports * 2;
        
        // Jupiter platform fees (if any) are already accounted in quotes
        transaction_fee + priority_fees
    }

    /// Validate that opportunity is still profitable after all fees
    pub fn validate_opportunity(
        &self,
        opportunity: &ArbitrageOpportunity,
        priority_fee_lamports: u64,
    ) -> bool {
        let total_fees = self.estimate_total_fees(opportunity, priority_fee_lamports);
        let net_profit = opportunity.estimated_profit_lamports.saturating_sub(total_fees);
        let net_profit_percent = if opportunity.input_amount > 0 {
            (net_profit as f64 / opportunity.input_amount as f64) * 100.0
        } else {
            0.0
        };

        net_profit_percent >= self.config.min_profit_percent
    }
}
