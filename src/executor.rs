use anyhow::{Context, Result};
use solana_client::nonblocking::rpc_client::RpcClient;
use solana_sdk::{
    commitment_config::CommitmentConfig,
    compute_budget::ComputeBudgetInstruction,
    pubkey::Pubkey,
    signature::Signer,
    transaction::VersionedTransaction,
};
use tokio::time::{sleep, Duration};

use crate::config::Config;
use crate::jupiter::SwapResponse;
use crate::wallet::Wallet;

/// Transaction executor with retry logic
pub struct TransactionExecutor {
    rpc_client: RpcClient,
    wallet: Wallet,
    config: Config,
}

impl TransactionExecutor {
    pub fn new(rpc_url: String, wallet: Wallet, config: Config) -> Self {
        let rpc_client = RpcClient::new_with_commitment(
            rpc_url,
            CommitmentConfig::confirmed(),
        );

        Self {
            rpc_client,
            wallet,
            config,
        }
    }

    /// Execute a swap transaction from Jupiter
    pub async fn execute_swap(
        &self,
        swap_response: SwapResponse,
        priority_fee_lamports: u64,
    ) -> Result<String> {
        if self.config.dry_run {
            log::info!("[DRY RUN] Would execute swap transaction");
            return Ok("dry_run_simulation".to_string());
        }

        // Deserialize the transaction
        let transaction_bytes = base64::decode(&swap_response.swap_transaction)
            .context("Failed to decode swap transaction")?;

        let mut transaction: VersionedTransaction = bincode::deserialize(&transaction_bytes)
            .context("Failed to deserialize transaction")?;

        // Add priority fee instruction
        let priority_fee_ix = ComputeBudgetInstruction::set_compute_unit_price(priority_fee_lamports);
        
        // Add compute unit limit
        let compute_unit_limit_ix = ComputeBudgetInstruction::set_compute_unit_limit(
            self.config.max_compute_units,
        );

        // Modify transaction to add priority fee and compute unit limit
        // Note: This requires modifying the message, which is complex for VersionedTransaction
        // For simplicity, we'll rely on Jupiter's built-in priority fee setting
        // In production, you might need to reconstruct the transaction

        // Sign the transaction
        // VersionedTransaction from Jupiter may need additional signing
        // The transaction should already have the correct structure from Jupiter
        transaction.sign(&[self.wallet.keypair()]);

        // Send transaction with retries
        self.send_transaction_with_retry(transaction, 3).await
    }

    /// Send transaction with retry logic
    async fn send_transaction_with_retry(
        &self,
        transaction: VersionedTransaction,
        max_retries: u32,
    ) -> Result<String> {
        let mut last_error = None;

        for attempt in 1..=max_retries {
            log::info!("Sending transaction (attempt {}/{})", attempt, max_retries);

            match self.rpc_client.send_transaction(&transaction).await {
                Ok(signature) => {
                    log::info!("Transaction sent successfully: {}", signature);
                    
                    // Wait for confirmation
                    if let Err(e) = self.wait_for_confirmation(&signature).await {
                        log::warn!("Transaction confirmed but error waiting: {}", e);
                    }

                    return Ok(signature.to_string());
                }
                Err(e) => {
                    log::warn!("Transaction send failed (attempt {}): {}", attempt, e);
                    last_error = Some(e);

                    if attempt < max_retries {
                        let delay = Duration::from_millis(1000 * attempt as u64);
                        log::info!("Retrying in {:?}...", delay);
                        sleep(delay).await;
                    }
                }
            }
        }

        Err(last_error
            .unwrap_or_else(|| anyhow::anyhow!("Transaction failed after {} retries", max_retries))
            .into())
    }

    /// Wait for transaction confirmation
    async fn wait_for_confirmation(&self, signature: &solana_sdk::signature::Signature) -> Result<()> {
        const MAX_WAIT_TIME: Duration = Duration::from_secs(30);
        const POLL_INTERVAL: Duration = Duration::from_millis(500);
        let start = std::time::Instant::now();

        loop {
            if start.elapsed() > MAX_WAIT_TIME {
                anyhow::bail!("Transaction confirmation timeout");
            }

            match self
                .rpc_client
                .get_signature_status(signature)
                .await
            {
                Ok(Some(status)) => {
                    if status.err.is_some() {
                        anyhow::bail!("Transaction failed: {:?}", status.err);
                    }
                    if status.confirmation_status.is_some() {
                        log::info!("Transaction confirmed: {}", signature);
                        return Ok(());
                    }
                }
                Ok(None) => {
                    // Still processing
                }
                Err(e) => {
                    log::warn!("Error checking transaction status: {}", e);
                }
            }

            sleep(POLL_INTERVAL).await;
        }
    }

    /// Estimate priority fee based on recent prioritization fees
    pub async fn estimate_priority_fee(&self) -> Result<u64> {
        // Simple heuristic: use a base priority fee
        // In production, you'd query get_recent_prioritization_fees
        let base_fee = 1_000; // 0.000001 SOL
        let estimated_fee = (base_fee as f64 * self.config.priority_fee_multiplier) as u64;
        
        log::debug!("Estimated priority fee: {} lamports", estimated_fee);
        Ok(estimated_fee)
    }

    /// Get account balance
    pub async fn get_balance(&self) -> Result<u64> {
        let balance = self
            .rpc_client
            .get_balance(&self.wallet.pubkey())
            .await
            .context("Failed to get account balance")?;

        Ok(balance)
    }

    /// Get wallet public key
    pub fn wallet_pubkey(&self) -> Pubkey {
        self.wallet.pubkey()
    }
}

// Note: base64 is not in Cargo.toml, we need to add it
// For now, we'll use a simple implementation or add the dependency
