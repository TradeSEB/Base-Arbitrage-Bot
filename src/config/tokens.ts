import { getAddress } from 'viem';
import type { TokenInfo } from '../types.js';
import {
  AERO,
  CBBTC,
  CBETH,
  DAI,
  USDBC,
  USDC,
  USDT,
  WETH,
} from './addresses.js';

export const BASE_TOKENS: TokenInfo[] = [
  { symbol: 'WETH', name: 'Wrapped Ether', address: getAddress(WETH), decimals: 18, stable: false },
  { symbol: 'USDC', name: 'USD Coin', address: getAddress(USDC), decimals: 6, stable: true },
  { symbol: 'USDbC', name: 'USD Base Coin', address: getAddress(USDBC), decimals: 6, stable: true },
  { symbol: 'DAI', name: 'Dai Stablecoin', address: getAddress(DAI), decimals: 18, stable: true },
  { symbol: 'USDT', name: 'Tether USD', address: getAddress(USDT), decimals: 6, stable: true },
  { symbol: 'cbETH', name: 'Coinbase Wrapped Staked ETH', address: getAddress(CBETH), decimals: 18, stable: false },
  { symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', address: getAddress(CBBTC), decimals: 8, stable: false },
  { symbol: 'AERO', name: 'Aerodrome', address: getAddress(AERO), decimals: 18, stable: false },
];

export const TOKEN_BY_ADDRESS = new Map(
  BASE_TOKENS.map((token) => [token.address.toLowerCase(), token]),
);

export const TOKEN_BY_SYMBOL = new Map(BASE_TOKENS.map((token) => [token.symbol.toUpperCase(), token]));

export function getToken(address: string): TokenInfo | undefined {
  return TOKEN_BY_ADDRESS.get(address.toLowerCase());
}

export function requireToken(address: string): TokenInfo {
  const token = getToken(address);
  if (!token) {
    throw new Error(`Unknown token: ${address}`);
  }
  return token;
}
