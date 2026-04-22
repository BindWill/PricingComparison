import { TradeRoute } from './types';

// ── Chain configs ──
const ETHEREUM  = { id: 1,     name: 'Ethereum' };
const ARBITRUM  = { id: 42161, name: 'Arbitrum' };
const BASE      = { id: 8453,  name: 'Base' };
const OPTIMISM  = { id: 10,    name: 'Optimism' };
const POLYGON   = { id: 137,   name: 'Polygon' };

// ── Token configs per chain ──
// Ethereum
const ETH_ETH   = { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'ETH',  decimals: 18, name: 'Ether' };
const USDC_ETH  = { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6,  name: 'USD Coin' };
const WBTC_ETH  = { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC', decimals: 8,  name: 'Wrapped BTC' };
const LINK_ETH  = { address: '0x514910771AF9Ca656af840dff83E8264EcF986CA', symbol: 'LINK', decimals: 18, name: 'Chainlink' };
const DAI_ETH   = { address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', symbol: 'DAI',  decimals: 18, name: 'Dai' };

// Arbitrum
const ETH_ARB   = { address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', symbol: 'ETH',  decimals: 18, name: 'Ether' };
const USDC_ARB  = { address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', decimals: 6,  name: 'USD Coin' };
const ARB_ARB   = { address: '0x912CE59144191C1204E64559FE8253a0e49E6548', symbol: 'ARB',  decimals: 18, name: 'Arbitrum' };

// Base
const ETH_BASE  = { address: '0x4200000000000000000000000000000000000006', symbol: 'ETH',  decimals: 18, name: 'Ether' };
const USDC_BASE = { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', decimals: 6,  name: 'USD Coin' };
const BRZ_BASE  = { address: '0xe9185Ee218caE427aF7B9764A011bb89FeA761B4', symbol: 'BRZ',  decimals: 18, name: 'Brazilian Digital (Base)' };

// Optimism
const ETH_OP    = { address: '0x4200000000000000000000000000000000000006', symbol: 'ETH',  decimals: 18, name: 'Ether' };
const USDC_OP   = { address: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', symbol: 'USDC', decimals: 6,  name: 'USD Coin' };
const OP_OP     = { address: '0x4200000000000000000000000000000000000042', symbol: 'OP',   decimals: 18, name: 'Optimism' };

// Polygon
const ETH_POLY  = { address: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', symbol: 'ETH',  decimals: 18, name: 'Ether' };
const USDC_POLY = { address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', symbol: 'USDC', decimals: 6,  name: 'USD Coin' };
// Brazilian real stablecoins — Polygon only (the single chain with meaningful BRZ/BRLA DEX liquidity)
const BRZ_POLY  = { address: '0x4eD141110F6EeeAbA9A1df36d8c26f684d2475Dc', symbol: 'BRZ',  decimals: 18, name: 'Brazilian Digital (Transfero)' };
const BRLA_POLY = { address: '0xE6A537a407488807F0bbeb0038B79004f19DDDFb', symbol: 'BRLA', decimals: 18, name: 'BRLA Digital' };

// ── Helper to make route pairs (sell + buy) ──
function makePair(
  id: string, chain: typeof ETHEREUM,
  base: typeof ETH_ETH, quote: typeof USDC_ETH,
  sellAmount: string, buyAmount: string
): { sell: TradeRoute; buy: TradeRoute } {
  return {
    sell: {
      id: `${id}-sell`, sourceChain: chain, destChain: chain,
      sourceToken: base, destToken: quote,
      inputAmount: sellAmount, displayName: `${base.symbol} → ${quote.symbol} (${chain.name})`,
    },
    buy: {
      id: `${id}-buy`, sourceChain: chain, destChain: chain,
      sourceToken: quote, destToken: base,
      inputAmount: buyAmount, displayName: `${quote.symbol} → ${base.symbol} (${chain.name})`,
    },
  };
}

// ── Define all token pairs ──
const PAIR_DEFS = [
  // ETH/USDC across chains
  makePair('eth-usdc-eth',  ETHEREUM, ETH_ETH,  USDC_ETH,  '1', '3500'),
  makePair('eth-usdc-arb',  ARBITRUM, ETH_ARB,  USDC_ARB,  '1', '3500'),
  makePair('eth-usdc-base', BASE,     ETH_BASE, USDC_BASE, '1', '3500'),
  makePair('eth-usdc-op',   OPTIMISM, ETH_OP,   USDC_OP,   '1', '3500'),
  // Polygon ETH excluded — bridged WETH address causes bad quotes

  // WBTC/USDC
  makePair('wbtc-usdc-eth', ETHEREUM, WBTC_ETH, USDC_ETH,  '1', '68000'),

  // LINK/USDC
  makePair('link-usdc-eth', ETHEREUM, LINK_ETH, USDC_ETH,  '100', '1500'),

  // DAI/USDC
  makePair('dai-usdc-eth',  ETHEREUM, DAI_ETH,  USDC_ETH,  '10000', '10000'),

  // ARB/USDC on Arbitrum
  makePair('arb-usdc-arb',  ARBITRUM, ARB_ARB,  USDC_ARB,  '1000', '500'),

  // OP/USDC on Optimism
  makePair('op-usdc-op',    OPTIMISM, OP_OP,    USDC_OP,   '1000', '1000'),

  // BRZ/USDC on Polygon — aggregators route via USDT (no deep direct BRZ/USDC pool)
  makePair('brz-usdc-poly',  POLYGON, BRZ_POLY,  USDC_POLY, '5000', '1000'),

  // BRZ/USDC on Base — direct BRZ/USDC pool (~$24k TVL, $41k daily volume)
  makePair('brz-usdc-base',  BASE,    BRZ_BASE,  USDC_BASE, '5000', '1000'),

  // BRLA/USDC on Polygon — direct Uniswap v3 USDC/BRLA pool (~$170k TVL).
  // BRLA has no tradeable liquidity on Ethereum/Arbitrum/Base/Optimism; CoinGecko
  // only lists Polygon + xDai/Celo/Moonbeam contracts and Base's BRLA pool has
  // $0 daily volume, so we keep BRLA as Polygon-only.
  makePair('brla-usdc-poly', POLYGON, BRLA_POLY, USDC_POLY, '5000', '1000'),
];

// Cross-chain bridges, stable-stable, and non-USDC quote pairs are intentionally
// not included. Dashboard is strictly "price every asset in USDC" so every route
// below is TOKEN → USDC (sell) and USDC → TOKEN (buy) on a single chain.

// Flatten all routes
export const TRADE_ROUTES: TradeRoute[] = PAIR_DEFS.flatMap((p) => [p.sell, p.buy]);

// Cross-chain list kept exported as empty for back-compat with UI imports.
export const CROSS_CHAIN_ROUTE_LIST: TradeRoute[] = [];

export function getRouteById(id: string): TradeRoute | undefined {
  return TRADE_ROUTES.find((r) => r.id === id);
}

// ── Token pair grouping ──
export interface TokenPair {
  id: string;
  baseToken: string;
  quoteToken: string;
  chain: string;
  chainId: number;
  sellRouteId: string;
  buyRouteId: string;
}

export const TOKEN_PAIRS: TokenPair[] = PAIR_DEFS.map((p) => ({
  id: p.sell.id.replace('-sell', ''),
  baseToken: p.sell.sourceToken.symbol,
  quoteToken: p.sell.destToken.symbol,
  chain: p.sell.sourceChain.name,
  chainId: p.sell.sourceChain.id,
  sellRouteId: p.sell.id,
  buyRouteId: p.buy.id,
}));

// All unique chains
export const ALL_CHAINS = [...new Set(TOKEN_PAIRS.map((p) => p.chain))];

// All unique base tokens
export const ALL_TOKENS = [...new Set(TOKEN_PAIRS.map((p) => p.baseToken))];
