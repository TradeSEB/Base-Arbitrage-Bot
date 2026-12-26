import type { AppConfig } from '../config/env.js';
import type { Logger } from '../monitoring/logger.js';

export class CircuitBreaker {
  private consecutiveFailures = 0;
  private dailyPnlUsd = 0;
  private dayStamp = utcDay();
  private tripped = false;
  private reason = '';

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
  ) {}

  get isTripped(): boolean {
    this.rollDay();
    return this.tripped;
  }

  get tripReason(): string {
    return this.reason;
  }

  get pnlUsd(): number {
    this.rollDay();
    return this.dailyPnlUsd;
  }

  recordSuccess(pnlUsd: number): void {
    this.rollDay();
    this.consecutiveFailures = 0;
    this.dailyPnlUsd += pnlUsd;
    this.evaluate();
  }

  recordFailure(lossUsd = 0): void {
    this.rollDay();
    this.consecutiveFailures += 1;
    this.dailyPnlUsd -= Math.abs(lossUsd);
    this.evaluate();
  }

  reset(): void {
    this.consecutiveFailures = 0;
    this.tripped = false;
    this.reason = '';
  }

  private evaluate(): void {
    if (this.consecutiveFailures >= this.config.maxConsecutiveFailures) {
      this.trip(`consecutive failures reached ${this.consecutiveFailures}`);
    }
    if (this.dailyPnlUsd <= -this.config.dailyLossLimitUsd) {
      this.trip(`daily loss limit hit (${this.dailyPnlUsd.toFixed(2)} USD)`);
    }
  }

  private trip(reason: string): void {
    if (this.tripped) return;
    this.tripped = true;
    this.reason = reason;
    this.logger.error({ reason }, 'circuit breaker tripped');
  }

  private rollDay(): void {
    const today = utcDay();
    if (today !== this.dayStamp) {
      this.dayStamp = today;
      this.dailyPnlUsd = 0;
      this.consecutiveFailures = 0;
      this.tripped = false;
      this.reason = '';
    }
  }
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}
