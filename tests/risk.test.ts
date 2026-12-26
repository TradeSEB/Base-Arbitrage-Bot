import { describe, expect, it } from 'vitest';
import { CircuitBreaker } from '../src/risk/circuitBreaker.js';
import type { AppConfig } from '../src/config/env.js';
import { createLogger } from '../src/monitoring/logger.js';

const config = {
  logLevel: 'fatal',
  logPretty: false,
  maxConsecutiveFailures: 3,
  dailyLossLimitUsd: 10,
} as AppConfig;

describe('circuit breaker', () => {
  it('trips after consecutive failures', () => {
    const breaker = new CircuitBreaker(config, createLogger(config));
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.isTripped).toBe(false);
    breaker.recordFailure();
    expect(breaker.isTripped).toBe(true);
  });

  it('resets after success', () => {
    const breaker = new CircuitBreaker(config, createLogger(config));
    breaker.recordFailure();
    breaker.recordSuccess(1);
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.isTripped).toBe(false);
  });
});
