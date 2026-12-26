import type { PublicClient, WalletClient } from 'viem';
import { estimateArbGas, gasCostWei, quoteGas } from './chain/gas.js';
import type { AppConfig } from './config/env.js';
import { discoverPools } from './dex/discovery.js';
import { PoolStateCache } from './dex/state.js';
import { ArbExecutor } from './execution/executor.js';
import { simulateOpportunity } from './execution/simulator.js';
import type { Logger } from './monitoring/logger.js';
import type { Alerter } from './monitoring/alerts.js';
import type { MetricsServer } from './monitoring/metrics.js';
import { CircuitBreaker } from './risk/circuitBreaker.js';
import { assertGasLimits, assertOpportunityLimits } from './risk/limits.js';
import { PriceOracle } from './strategy/pricing.js';
import { scanOpportunities } from './strategy/scanner.js';
import type { BotStats, SizedOpportunity } from './types.js';
import { errorMessage } from './utils/errors.js';
import { sleep } from './utils/sleep.js';
import { formatUnitsSafe } from './utils/bigint.js';
import { requireToken } from './config/tokens.js';

export class ArbitrageBot {
  readonly stats: BotStats = {
    scans: 0,
    opportunities: 0,
    simulations: 0,
    executions: 0,
    successes: 0,
    failures: 0,
    dryRuns: 0,
    realizedPnlUsd: 0,
  };

  private running = false;
  private readonly cache = new PoolStateCache();
  private readonly oracle = new PriceOracle(() => this.cache.all());
  private readonly breaker: CircuitBreaker;
  private readonly executor: ArbExecutor;
  private flashFeeBps = 5;

  constructor(
    private readonly config: AppConfig,
    private readonly client: PublicClient,
    wallet: WalletClient | undefined,
    private readonly logger: Logger,
    private readonly metrics: MetricsServer,
    private readonly alerter: Alerter,
  ) {
    this.breaker = new CircuitBreaker(config, logger);
    this.executor = new ArbExecutor(config, client, wallet, logger);
  }

  async initialize(): Promise<void> {
    const refs = await discoverPools(this.client, this.config, this.logger);
    if (refs.length === 0) {
      throw new Error('No pools discovered. Check RPC connectivity and token allowlist.');
    }
    this.cache.setRefs(refs);
    await this.cache.refresh(this.client, this.logger);
    this.logger.info(
      {
        pools: refs.length,
        live: this.cache.all().length,
        dryRun: this.config.dryRun,
        liveTrading: this.config.liveTrading,
      },
      'bot initialized',
    );
  }

  async scanOnce(): Promise<SizedOpportunity[]> {
    const started = Date.now();
    const blockNumber = await this.cache.refresh(this.client, this.logger);
    const gas = await quoteGas(this.client, this.config);
    assertGasLimits(gas.gasPrice, this.config);

    const hopsGuess = this.config.maxHops;
    const gasLimit = estimateArbGas(hopsGuess, this.config.useFlashLoan);
    const { opportunities } = scanOpportunities({
      config: this.config,
      refs: this.cache.getRefs(),
      pools: this.cache.asMap(),
      oracle: this.oracle,
      gasCostWei: gasCostWei(gasLimit, gas.gasPrice),
      flashFeeBps: this.config.useFlashLoan ? this.flashFeeBps : 0,
      blockNumber,
      logger: this.logger,
    });

    this.stats.scans += 1;
    this.stats.lastScanAt = Date.now();
    this.metrics.scans.inc();
    this.metrics.scanDuration.observe((Date.now() - started) / 1000);
    if (opportunities.length > 0) {
      this.stats.opportunities += opportunities.length;
      this.stats.lastOpportunityAt = Date.now();
      this.metrics.opportunities.inc(opportunities.length);
    }
    return opportunities;
  }

  async run(): Promise<void> {
    this.running = true;
    await this.alerter.send(
      `Base arb bot started (${this.config.dryRun ? 'dry-run' : 'LIVE'}) on chain ${this.config.chainId}`,
    );

    while (this.running) {
      try {
        if (this.breaker.isTripped) {
          this.logger.error({ reason: this.breaker.tripReason }, 'trading halted by circuit breaker');
          await sleep(this.config.scanIntervalMs * 4);
          continue;
        }

        const opportunities = await this.scanOnce();
        const best = opportunities[0];
        if (best) {
          await this.handleOpportunity(best);
        }
      } catch (error) {
        this.stats.failures += 1;
        this.metrics.failures.inc();
        this.logger.error({ err: errorMessage(error) }, 'scan loop error');
      }
      await sleep(this.config.scanIntervalMs);
    }
  }

  stop(): void {
    this.running = false;
  }

  snapshot(): Record<string, unknown> {
    return {
      pools: this.cache.all().length,
      breaker: this.breaker.isTripped,
      breakerReason: this.breaker.tripReason,
      dailyPnlUsd: this.breaker.pnlUsd,
    };
  }

  private async handleOpportunity(opportunity: SizedOpportunity): Promise<void> {
    const token = requireToken(opportunity.path.startToken);
    const tradeUsd = this.oracle.toUsd(opportunity.path.startToken, opportunity.amountIn);
    assertOpportunityLimits(opportunity, this.config, tradeUsd);

    this.stats.simulations += 1;
    const simulation = await simulateOpportunity(this.client, opportunity, this.logger);
    if (!simulation.ok) {
      this.logger.info({ path: opportunity.path.id }, 'opportunity failed re-simulation');
      return;
    }

    this.logger.info(
      {
        path: opportunity.path.venues.join(' -> '),
        hops: opportunity.path.hops.map((hop) => `${hop.dexId}:${token.symbol}`),
        amountIn: formatUnitsSafe(opportunity.amountIn, token.decimals),
        amountOut: formatUnitsSafe(opportunity.amountOut, token.decimals),
        netProfitUsd: Number(opportunity.netProfitUsd.toFixed(4)),
        profitBps: opportunity.profitBps,
        start: token.symbol,
      },
      'opportunity found',
    );

    const result = await this.executor.execute(opportunity);
    this.metrics.lastProfitUsd.set(opportunity.netProfitUsd);

    if (result.dryRun) {
      this.stats.dryRuns += 1;
      this.metrics.dryRuns.inc();
      return;
    }

    this.stats.executions += 1;
    this.metrics.executions.inc();
    if (result.hash && !result.error) {
      this.stats.successes += 1;
      this.stats.realizedPnlUsd += opportunity.netProfitUsd;
      this.breaker.recordSuccess(opportunity.netProfitUsd);
      await this.alerter.send(
        `Arb success ${token.symbol} +$${opportunity.netProfitUsd.toFixed(2)} tx=${result.hash}`,
      );
    } else {
      this.stats.failures += 1;
      this.metrics.failures.inc();
      this.breaker.recordFailure(0);
      await this.alerter.send(`Arb failed: ${result.error ?? 'unknown error'}`);
    }
  }
}
