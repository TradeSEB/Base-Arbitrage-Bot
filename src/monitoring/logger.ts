import pino, { type Logger } from 'pino';
import type { AppConfig } from '../config/env.js';

export function createLogger(config: AppConfig): Logger {
  return pino({
    level: config.logLevel,
    base: { service: 'base-arbitrage-bot' },
    redact: {
      paths: ['privateKey', 'PRIVATE_KEY', 'config.privateKey', 'telegramBotToken'],
      censor: '[redacted]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(config.logPretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'SYS:standard' },
          },
        }
      : {}),
  });
}

export type { Logger };
