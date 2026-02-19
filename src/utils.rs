use anyhow::Result;
use log::LevelFilter;

/// Initialize logging based on log level string
pub fn init_logging(log_level: &str) -> Result<()> {
    let filter = match log_level.to_lowercase().as_str() {
        "trace" => LevelFilter::Trace,
        "debug" => LevelFilter::Debug,
        "info" => LevelFilter::Info,
        "warn" => LevelFilter::Warn,
        "error" => LevelFilter::Error,
        _ => LevelFilter::Info,
    };

    env_logger::Builder::from_default_env()
        .filter_level(filter)
        .format_timestamp_secs()
        .format_module_path(false)
        .init();

    Ok(())
}

/// Format lamports to SOL
pub fn lamports_to_sol(lamports: u64) -> f64 {
    lamports as f64 / 1_000_000_000.0
}

/// Format SOL to lamports
pub fn sol_to_lamports(sol: f64) -> u64 {
    (sol * 1_000_000_000.0) as u64
}

/// Calculate percentage change
pub fn calculate_percentage_change(initial: u64, final_value: u64) -> f64 {
    if initial == 0 {
        return 0.0;
    }
    ((final_value as f64 - initial as f64) / initial as f64) * 100.0
}

/// Rate limiter helper - simple delay
pub async fn rate_limit_delay(ms: u64) {
    tokio::time::sleep(tokio::time::Duration::from_millis(ms)).await;
}
