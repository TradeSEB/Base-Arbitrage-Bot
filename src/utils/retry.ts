import { sleep } from './sleep.js';

export interface RetryOptions {
  retries: number;
  minDelayMs: number;
  maxDelayMs: number;
  factor?: number;
  onRetry?: (error: unknown, attempt: number) => void;
}

export async function retry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const factor = options.factor ?? 2;
  let delay = options.minDelayMs;
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === options.retries) break;
      options.onRetry?.(error, attempt + 1);
      await sleep(delay);
      delay = Math.min(options.maxDelayMs, Math.floor(delay * factor));
    }
  }

  throw lastError;
}
