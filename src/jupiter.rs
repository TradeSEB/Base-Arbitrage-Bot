use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use solana_sdk::pubkey::Pubkey;
use std::str::FromStr;

const JUPITER_QUOTE_API: &str = "https://quote-api.jup.ag/v6/quote";
const JUPITER_SWAP_API: &str = "https://quote-api.jup.ag/v6/swap";

/// Jupiter quote response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuoteResponse {
    pub input_mint: String,
    pub in_amount: String,
    pub output_mint: String,
    pub out_amount: String,
    pub other_amount_threshold: String,
    pub swap_mode: String,
    pub slippage_bps: u16,
    pub platform_fee: Option<PlatformFee>,
    pub price_impact_pct: Option<String>,
    pub route_plan: Vec<RoutePlan>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformFee {
    pub amount: String,
    pub fee_bps: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutePlan {
    pub swap_info: SwapInfo,
    pub percent: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SwapInfo {
    pub amm_key: String,
    pub label: String,
    pub input_mint: String,
    pub output_mint: String,
    pub in_amount: String,
    pub out_amount: String,
    pub fee_amount: String,
    pub fee_mint: String,
}

/// Jupiter swap request
#[derive(Debug, Clone, Serialize)]
pub struct SwapRequest {
    pub quote_response: QuoteResponse,
    pub user_public_key: String,
    pub wrap_and_unwrap_sol: Option<bool>,
    pub dynamic_compute_unit_limit: Option<bool>,
    pub prioritization_fee_lamports: Option<u64>,
}

/// Jupiter swap response
#[derive(Debug, Clone, Deserialize)]
pub struct SwapResponse {
    pub swap_transaction: String,
    pub last_valid_block_height: Option<u64>,
}

/// Jupiter API client
pub struct JupiterClient {
    client: reqwest::Client,
}

impl JupiterClient {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }

    /// Get a quote for swapping tokens
    pub async fn get_quote(
        &self,
        input_mint: &str,
        output_mint: &str,
        amount: u64,
        slippage_bps: u16,
    ) -> Result<QuoteResponse> {
        let url = format!(
            "{}?inputMint={}&outputMint={}&amount={}&slippageBps={}&onlyDirectRoutes=false",
            JUPITER_QUOTE_API, input_mint, output_mint, amount, slippage_bps
        );

        log::debug!("Requesting quote: {}", url);

        let response = self
            .client
            .get(&url)
            .send()
            .await
            .context("Failed to send quote request")?;

        if !response.status().is_success() {
            let status = response.status();
            let text = response.text().await.unwrap_or_default();
            anyhow::bail!("Jupiter API error ({}): {}", status, text);
        }

        let quote: QuoteResponse = response
            .json()
            .await
            .context("Failed to parse quote response")?;

        Ok(quote)
    }

    /// Get swap transaction from Jupiter
    pub async fn get_swap_transaction(
        &self,
        quote: QuoteResponse,
        user_pubkey: Pubkey,
        priority_fee_lamports: u64,
        dynamic_compute_unit_limit: bool,
    ) -> Result<SwapResponse> {
        let swap_request = SwapRequest {
            quote_response: quote,
            user_public_key: user_pubkey.to_string(),
            wrap_and_unwrap_sol: Some(true),
            dynamic_compute_unit_limit: Some(dynamic_compute_unit_limit),
            prioritization_fee_lamports: Some(priority_fee_lamports),
        };

        log::debug!("Requesting swap transaction for {}", user_pubkey);

        let response = self
            .client
            .post(JUPITER_SWAP_API)
            .json(&swap_request)
            .send()
            .await
            .context("Failed to send swap request")?;

        if !response.status().is_success() {
            let status = response.status();
            let text = response.text().await.unwrap_or_default();
            anyhow::bail!("Jupiter swap API error ({}): {}", status, text);
        }

        let swap: SwapResponse = response
            .json()
            .await
            .context("Failed to parse swap response")?;

        Ok(swap)
    }

    /// Parse token mint address from symbol (common tokens)
    pub fn parse_mint(symbol: &str) -> Result<String> {
        // Common Solana token addresses
        let mint = match symbol.to_uppercase().as_str() {
            "SOL" => "So11111111111111111111111111111111111111112",
            "USDC" => "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            "USDT" => "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
            _ => {
                // Try to parse as Pubkey
                Pubkey::from_str(symbol)
                    .map(|p| p.to_string())
                    .context(format!("Unknown token symbol: {}", symbol))?;
                symbol
            }
        };

        Ok(mint.to_string())
    }
}

impl Default for JupiterClient {
    fn default() -> Self {
        Self::new()
    }
}
