import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import type { FlashLoanProvider } from '../types.js';
import { BASE_CHAIN_ID } from './addresses.js';

loadDotenv();

const boolish = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  });

const csv = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_PRETTY: boolish.default(false),
  RPC_URL: z.string().url(),
  RPC_URL_FALLBACKS: csv,
  CHAIN_ID: z.coerce.number().int().default(BASE_CHAIN_ID),
  PRIVATE_KEY: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  EXECUTOR_ADDRESS: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  DRY_RUN: boolish.default(true),
  LIVE_TRADING: boolish.default(false),
  SCAN_INTERVAL_MS: z.coerce.number().int().positive().default(1200),
  MAX_HOPS: z.coerce.number().int().min(2).max(3).default(3),
  MIN_PROFIT_USD: z.coerce.number().nonnegative().default(1.5),
  MIN_PROFIT_BPS: z.coerce.number().nonnegative().default(8),
  MAX_TRADE_USD: z.coerce.number().positive().default(750),
  MAX_SLIPPAGE_BPS: z.coerce.number().int().nonnegative().default(30),
  MAX_GAS_PRICE_GWEI: z.coerce.number().positive().default(0.15),
  MAX_PRIORITY_FEE_GWEI: z.coerce.number().nonnegative().default(0.02),
  GAS_LIMIT_BUFFER_BPS: z.coerce.number().int().positive().default(12000),
  DAILY_LOSS_LIMIT_USD: z.coerce.number().positive().default(50),
  MAX_CONSECUTIVE_FAILURES: z.coerce.number().int().positive().default(5),
  MAX_PRICE_IMPACT_BPS: z.coerce.number().int().positive().default(80),
  USE_FLASHLOAN: boolish.default(true),
  FLASHLOAN_PROVIDER: z.enum(['aave', 'balancer', 'none']).default('aave'),
  TX_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  CONFIRMATIONS: z.coerce.number().int().positive().default(1),
  DEADLINE_SECONDS: z.coerce.number().int().positive().default(20),
  PRIVATE_TX_RPC_URL: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  METRICS_ENABLED: boolish.default(true),
  METRICS_HOST: z.string().default('0.0.0.0'),
  METRICS_PORT: z.coerce.number().int().positive().default(9090),
  HEALTH_PORT: z.coerce.number().int().positive().default(8080),
  TELEGRAM_BOT_TOKEN: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  TELEGRAM_CHAT_ID: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined)),
  TOKEN_ALLOWLIST: csv,
});

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  logPretty: boolean;
  rpcUrl: string;
  rpcFallbacks: string[];
  chainId: number;
  privateKey?: `0x${string}`;
  executorAddress?: `0x${string}`;
  dryRun: boolean;
  liveTrading: boolean;
  scanIntervalMs: number;
  maxHops: number;
  minProfitUsd: number;
  minProfitBps: number;
  maxTradeUsd: number;
  maxSlippageBps: number;
  maxGasPriceGwei: number;
  maxPriorityFeeGwei: number;
  gasLimitBufferBps: number;
  dailyLossLimitUsd: number;
  maxConsecutiveFailures: number;
  maxPriceImpactBps: number;
  useFlashLoan: boolean;
  flashLoanProvider: FlashLoanProvider;
  txTimeoutMs: number;
  confirmations: number;
  deadlineSeconds: number;
  privateTxRpcUrl?: string;
  metricsEnabled: boolean;
  metricsHost: string;
  metricsPort: number;
  healthPort: number;
  telegramBotToken?: string;
  telegramChatId?: string;
  tokenAllowlist: string[];
};

function normalizePrivateKey(value?: string): `0x${string}` | undefined {
  if (!value) return undefined;
  const key = value.startsWith('0x') ? value : `0x${value}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error('PRIVATE_KEY must be a 32-byte hex string');
  }
  return key as `0x${string}`;
}

function normalizeAddress(value?: string): `0x${string}` | undefined {
  if (!value) return undefined;
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`Invalid address: ${value}`);
  }
  return value as `0x${string}`;
}

export function loadConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  const parsed = envSchema.parse({ ...process.env, ...overrides });

  if (parsed.CHAIN_ID !== BASE_CHAIN_ID) {
    throw new Error(`This bot is Base-only. Expected chain id ${BASE_CHAIN_ID}, got ${parsed.CHAIN_ID}`);
  }

  const liveTrading = parsed.LIVE_TRADING && !parsed.DRY_RUN;
  const privateKey = normalizePrivateKey(parsed.PRIVATE_KEY);
  const executorAddress = normalizeAddress(parsed.EXECUTOR_ADDRESS);

  if (liveTrading && !privateKey) {
    throw new Error('LIVE_TRADING requires PRIVATE_KEY');
  }
  if (liveTrading && !executorAddress) {
    throw new Error('LIVE_TRADING requires EXECUTOR_ADDRESS of the deployed FlashArbExecutor');
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    logPretty: parsed.LOG_PRETTY,
    rpcUrl: parsed.RPC_URL,
    rpcFallbacks: parsed.RPC_URL_FALLBACKS,
    chainId: parsed.CHAIN_ID,
    privateKey,
    executorAddress,
    dryRun: !liveTrading,
    liveTrading,
    scanIntervalMs: parsed.SCAN_INTERVAL_MS,
    maxHops: parsed.MAX_HOPS,
    minProfitUsd: parsed.MIN_PROFIT_USD,
    minProfitBps: parsed.MIN_PROFIT_BPS,
    maxTradeUsd: parsed.MAX_TRADE_USD,
    maxSlippageBps: parsed.MAX_SLIPPAGE_BPS,
    maxGasPriceGwei: parsed.MAX_GAS_PRICE_GWEI,
    maxPriorityFeeGwei: parsed.MAX_PRIORITY_FEE_GWEI,
    gasLimitBufferBps: parsed.GAS_LIMIT_BUFFER_BPS,
    dailyLossLimitUsd: parsed.DAILY_LOSS_LIMIT_USD,
    maxConsecutiveFailures: parsed.MAX_CONSECUTIVE_FAILURES,
    maxPriceImpactBps: parsed.MAX_PRICE_IMPACT_BPS,
    useFlashLoan: parsed.USE_FLASHLOAN && parsed.FLASHLOAN_PROVIDER !== 'none',
    flashLoanProvider: parsed.FLASHLOAN_PROVIDER,
    txTimeoutMs: parsed.TX_TIMEOUT_MS,
    confirmations: parsed.CONFIRMATIONS,
    deadlineSeconds: parsed.DEADLINE_SECONDS,
    privateTxRpcUrl: parsed.PRIVATE_TX_RPC_URL,
    metricsEnabled: parsed.METRICS_ENABLED,
    metricsHost: parsed.METRICS_HOST,
    metricsPort: parsed.METRICS_PORT,
    healthPort: parsed.HEALTH_PORT,
    telegramBotToken: parsed.TELEGRAM_BOT_TOKEN,
    telegramChatId: parsed.TELEGRAM_CHAT_ID,
    tokenAllowlist: parsed.TOKEN_ALLOWLIST.map((symbol) => symbol.toUpperCase()),
  };
}
