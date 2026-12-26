import type { Address } from 'viem';
import { sameAddress } from '../utils/address.js';
import type { ArbPath, Hop, PoolRef, PoolState } from '../types.js';

interface Edge {
  pool: PoolRef;
  tokenIn: Address;
  tokenOut: Address;
}

function hopFrom(edge: Edge, state?: PoolState): Hop {
  const zeroForOne = sameAddress(edge.tokenIn, edge.pool.token0);
  const fee =
    state && (state.kind === 'v3' || state.kind === 'slipstream')
      ? state.fee
      : state && (state.kind === 'v2' || state.kind === 'aerodrome')
        ? state.feeBps
        : (edge.pool.fee ?? 0);
  const tickSpacing =
    state && (state.kind === 'v3' || state.kind === 'slipstream')
      ? state.tickSpacing
      : (edge.pool.tickSpacing ?? 0);

  return {
    dexId: edge.pool.dexId,
    kind: edge.pool.kind,
    pool: edge.pool.address,
    tokenIn: edge.tokenIn,
    tokenOut: edge.tokenOut,
    fee,
    tickSpacing,
    stable: Boolean(edge.pool.stable),
    zeroForOne,
  };
}

function pathId(hops: Hop[]): string {
  return hops.map((hop) => `${hop.dexId}:${hop.pool}:${hop.tokenIn}->${hop.tokenOut}`).join('|');
}

export function buildEdges(pools: PoolRef[]): Map<string, Edge[]> {
  const graph = new Map<string, Edge[]>();
  const add = (token: Address, edge: Edge) => {
    const key = token.toLowerCase();
    const list = graph.get(key) ?? [];
    list.push(edge);
    graph.set(key, list);
  };

  for (const pool of pools) {
    add(pool.token0, { pool, tokenIn: pool.token0, tokenOut: pool.token1 });
    add(pool.token1, { pool, tokenIn: pool.token1, tokenOut: pool.token0 });
  }
  return graph;
}

export function findCycles(
  pools: PoolRef[],
  startTokens: Address[],
  maxHops: number,
  states: Map<string, PoolState>,
): ArbPath[] {
  const graph = buildEdges(pools);
  const paths: ArbPath[] = [];
  const seen = new Set<string>();

  const walk = (start: Address, current: Address, hops: Hop[], usedPools: Set<string>) => {
    if (hops.length >= 2 && sameAddress(current, start)) {
      const id = pathId(hops);
      if (!seen.has(id)) {
        seen.add(id);
        paths.push({
          id,
          startToken: start,
          hops: [...hops],
          venues: [...new Set(hops.map((hop) => hop.dexId))],
        });
      }
      return;
    }
    if (hops.length >= maxHops) return;

    const edges = graph.get(current.toLowerCase()) ?? [];
    for (const edge of edges) {
      const poolKey = edge.pool.address.toLowerCase();
      if (usedPools.has(poolKey)) continue;
      if (hops.length === maxHops - 1 && !sameAddress(edge.tokenOut, start)) continue;
      usedPools.add(poolKey);
      hops.push(hopFrom(edge, states.get(poolKey)));
      walk(start, edge.tokenOut, hops, usedPools);
      hops.pop();
      usedPools.delete(poolKey);
    }
  };

  for (const start of startTokens) {
    walk(start, start, [], new Set());
  }

  return paths.filter((path) => path.venues.length >= 1);
}

export function twoVenueSamePair(paths: ArbPath[]): ArbPath[] {
  return paths.filter((path) => path.hops.length === 2 && path.venues.length === 2);
}
