import http from 'node:http';
import type { AppConfig } from '../config/env.js';
import type { BotStats } from '../types.js';
import type { Logger } from './logger.js';

export class HealthServer {
  private server?: http.Server;
  private ready = false;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly stats: () => BotStats,
    private readonly extra: () => Record<string, unknown>,
  ) {}

  setReady(ready: boolean): void {
    this.ready = ready;
  }

  start(): void {
    this.server = http.createServer((req, res) => {
      if (req.url === '/health' || req.url === '/ready') {
        const body = {
          ok: this.ready,
          dryRun: this.config.dryRun,
          liveTrading: this.config.liveTrading,
          stats: this.stats(),
          ...this.extra(),
        };
        res.writeHead(this.ready ? 200 : 503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body, jsonReplacer));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    this.server.listen(this.config.healthPort, this.config.metricsHost, () => {
      this.logger.info({ port: this.config.healthPort }, 'health server listening');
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

function jsonReplacer(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}
