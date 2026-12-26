export class BotError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'BotError';
  }
}

export class ConfigError extends BotError {
  constructor(message: string) {
    super(message, 'CONFIG', false);
    this.name = 'ConfigError';
  }
}

export class RpcError extends BotError {
  constructor(message: string) {
    super(message, 'RPC', true);
    this.name = 'RpcError';
  }
}

export class RiskRejectedError extends BotError {
  constructor(message: string) {
    super(message, 'RISK_REJECTED', false);
    this.name = 'RiskRejectedError';
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
