#!/usr/bin/env node
import { Command } from 'commander';
import { assertBaseChain, createRpcClient } from './chain/provider.js';
import { createTradingWallet } from './chain/wallet.js';
import { loadConfig } from './config/env.js';
import { discoverPools } from './dex/discovery.js';
import { ArbitrageBot } from './bot.js';
import { Alerter } from './monitoring/alerts.js';
import { HealthServer } from './monitoring/health.js';
import { createLogger } from './monitoring/logger.js';
import { MetricsServer } from './monitoring/metrics.js';
import { errorMessage } from './utils/errors.js';

async function withRuntime<T>(fn: (ctx: {
  config: ReturnType<typeof loadConfig>;
  logger: ReturnType<typeof createLogger>;
  client: ReturnType<typeof createRpcClient>;
}) => Promise<T>): Promise<T> {
  const config = loadConfig();
  const logger = createLogger(config);
  const client = createRpcClient(config);
  const block = await assertBaseChain(client);
  logger.info({ block: block.toString(), rpc: config.rpcUrl, dryRun: config.dryRun }, 'connected to Base');
  return fn({ config, logger, client });
}

async function startBot(): Promise<void> {
  await withRuntime(async ({ config, logger, client }) => {
    const wallet = createTradingWallet(config);
    const metrics = new MetricsServer(config, logger);
    const alerter = new Alerter(config, logger);
    const bot = new ArbitrageBot(config, client, wallet, logger, metrics, alerter);
    const health = new HealthServer(config, logger, () => bot.stats, () => bot.snapshot());

    metrics.start();
    health.start();
    await bot.initialize();
    health.setReady(true);

    const shutdown = async (signal: string) => {
      logger.info({ signal }, 'shutting down');
      bot.stop();
      health.setReady(false);
      await Promise.allSettled([health.stop(), metrics.stop()]);
      process.exit(0);
    };
    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));

    await bot.run();
  });
}

async function scanOnce(): Promise<void> {
  await withRuntime(async ({ config, logger, client }) => {
    const metrics = new MetricsServer({ ...config, metricsEnabled: false }, logger);
    const bot = new ArbitrageBot(config, client, undefined, logger, metrics, new Alerter(config, logger));
    await bot.initialize();
    const opportunities = await bot.scanOnce();
    logger.info({ count: opportunities.length }, 'scan finished');
    for (const opportunity of opportunities.slice(0, 10)) {
      logger.info(
        {
          venues: opportunity.path.venues,
          start: opportunity.path.startToken,
          amountIn: opportunity.amountIn.toString(),
          amountOut: opportunity.amountOut.toString(),
          netProfitUsd: opportunity.netProfitUsd,
          profitBps: opportunity.profitBps,
        },
        'candidate',
      );
    }
  });
}

async function discover(): Promise<void> {
  await withRuntime(async ({ config, logger, client }) => {
    const pools = await discoverPools(client, config, logger);
    logger.info({ count: pools.length }, 'pool discovery finished');
    for (const pool of pools) {
      logger.info(
        { dex: pool.dexId, pool: pool.address, token0: pool.token0, token1: pool.token1, kind: pool.kind },
        'pool',
      );
    }
  });
}

async function status(): Promise<void> {
  await withRuntime(async ({ config, logger, client }) => {
    const [block, gas] = await Promise.all([client.getBlockNumber(), client.getGasPrice()]);
    logger.info(
      {
        chainId: config.chainId,
        block: block.toString(),
        gasPriceWei: gas.toString(),
        dryRun: config.dryRun,
        liveTrading: config.liveTrading,
        flashloan: config.useFlashLoan ? config.flashLoanProvider : 'none',
      },
      'status',
    );
  });
}

const program = new Command();
program.name('base-arbitrage-bot').description('Multi-DEX arbitrage bot for Base').version('1.0.0');
program.command('start').description('Run the scan/execute loop').action(startBot);
program.command('scan').description('Run a single scan and print candidates').action(scanOnce);
program.command('discover').description('Discover watched pools across configured DEXes').action(discover);
program.command('status').description('Check RPC, chain id, and runtime flags').action(status);

program.parseAsync(process.argv).catch((error) => {
  console.error(errorMessage(error));
  process.exit(1);
});
