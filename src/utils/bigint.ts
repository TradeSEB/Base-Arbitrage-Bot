export const ZERO = 0n;
export const ONE = 1n;
export const BPS = 10_000n;
export const Q96 = 2n ** 96n;
export const Q192 = 2n ** 192n;
export const E6 = 1_000_000n;
export const E18 = 10n ** 18n;

export function minBig(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function maxBig(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

export function absBig(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function mulDiv(a: bigint, b: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new Error('division by zero');
  }
  return (a * b) / denominator;
}

export function mulDivRoundingUp(a: bigint, b: bigint, denominator: bigint): bigint {
  const result = mulDiv(a, b, denominator);
  return (a * b) % denominator === 0n ? result : result + 1n;
}

export function ceilDiv(a: bigint, b: bigint): bigint {
  return a === 0n ? 0n : (a - 1n) / b + 1n;
}

export function bpsOf(amount: bigint, bps: number | bigint): bigint {
  return (amount * BigInt(bps)) / BPS;
}

export function applySlippage(amount: bigint, slippageBps: number): bigint {
  return (amount * (BPS - BigInt(slippageBps))) / BPS;
}

export function toUnit(amount: bigint, decimals: number): number {
  const base = 10 ** decimals;
  return Number(amount) / base;
}

export function fromUnit(amount: number, decimals: number): bigint {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`Invalid unit amount: ${amount}`);
  }
  const [whole, fraction = ''] = amount.toFixed(decimals).split('.');
  const padded = (fraction + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || '0');
}

export function formatUnitsSafe(amount: bigint, decimals: number, precision = 6): string {
  const negative = amount < 0n;
  const value = negative ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const frac = value % base;
  const fracStr = frac.toString().padStart(decimals, '0').slice(0, precision).replace(/0+$/, '');
  const rendered = fracStr.length > 0 ? `${whole.toString()}.${fracStr}` : whole.toString();
  return negative ? `-${rendered}` : rendered;
}
