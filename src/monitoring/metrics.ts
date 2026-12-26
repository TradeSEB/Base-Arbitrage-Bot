import http from 'node:http';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import type { AppConfig } from '../config/env.js';
import type { Logger } from './logger.js';

export class MetricsServer {
  readonly registry = new Registry();
  readonly scans: Counter;
  readonly opportunities: Counter;
  readonly executions: Counter;
  readonly failures: Counter;
  readonly dryRuns: Counter;
  readonly lastProfitUsd: Gauge;
  readonly scanDuration: Histogram;
  private server?: http.Server;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
  ) {
    collectDefaultMetrics({ register: this.registry });
    this.scans = new Counter({ name: 'arb_scans_total', help: 'Scan loops', registers: [this.registry] });
    this.opportunities = new Counter({
      name: 'arb_opportunities_total',
      help: 'Profitable opportunities found',
      registers: [this.registry],
    });
    this.executions = new Counter({
      name: 'arb_executions_total',
      help: 'Live executions submitted',
      registers: [this.registry],
    });
    this.failures = new Counter({
      name: 'arb_failures_total',
      help: 'Failed executions or scans',
      registers: [this.registry],
    });
    this.dryRuns = new Counter({
      name: 'arb_dry_runs_total',
      help: 'Dry-run opportunity accepts',
      registers: [this.registry],
    });
    this.lastProfitUsd = new Gauge({
      name: 'arb_last_profit_usd',
      help: 'Last accepted opportunity net profit in USD',
      registers: [this.registry],
    });
    this.scanDuration = new Histogram({
      name: 'arb_scan_duration_seconds',
      help: 'Scan loop duration',
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5],
      registers: [this.registry],
    });
  }

  start(): void {
    if (!this.config.metricsEnabled) return;
    this.server = http.createServer(async (req, res) => {
      if (req.url === '/metrics') {
        res.writeHead(200, { 'Content-Type': this.registry.contentType });
        res.end(await this.registry.metrics());
        return;
      }
      res.writeHead(404);
      res.end();
    });
    this.server.listen(this.config.metricsPort, this.config.metricsHost, () => {
      this.logger.info({ port: this.config.metricsPort }, 'metrics server listening');
    });
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}
