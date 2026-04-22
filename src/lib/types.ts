export interface TradeRoute {
  id: string;
  sourceChain: ChainConfig;
  destChain: ChainConfig;
  sourceToken: TokenConfig;
  destToken: TokenConfig;
  inputAmount: string; // human-readable amount (e.g. "1" for 1 ETH)
  displayName: string;
}

export interface ChainConfig {
  id: number;
  name: string;
  rpcUrl?: string;
}

export interface TokenConfig {
  address: string;
  symbol: string;
  decimals: number;
  name: string;
}

export interface NormalizedQuote {
  provider: string;
  sourceChain: string;
  destChain: string;
  sourceToken: string;
  destToken: string;
  inputAmount: string;
  outputAmount: string;
  gasEstimateUsd: number;
  effectiveRate: number; // output / input
  timestamp: number;
}

export interface QuoteRow {
  id: number;
  timestamp: number;
  provider: string;
  route_id: string;
  source_chain: string;
  dest_chain: string;
  source_token: string;
  dest_token: string;
  input_amount: string;
  output_amount: string;
  gas_estimate_usd: number;
  effective_rate: number;
}

export interface RouteStats {
  routeId: string;
  displayName: string;
  latestQuotes: QuoteRow[];
  bestProvider: string;
  winRate24h: Record<string, number>; // provider -> win percentage
}
