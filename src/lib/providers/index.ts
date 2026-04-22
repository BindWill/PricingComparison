import { TradeRoute, NormalizedQuote } from '../types';
import { ProviderType } from '../providerColors';

// Bridge / Intent
import { getOrdaQuote } from './orda';
import { getLifiQuote } from './lifi';

// DEXs
import { getUniswapQuote } from './uniswap';
import { getSushiswapQuote } from './sushiswap';
import { getCurveQuote } from './curve';
import { getCowSwapQuote } from './cowswap';

// Aggregators
import { getParaswapQuote } from './paraswap';
import { getKyberswapQuote } from './kyberswap';
import { get1inchQuote } from './oneinch';
import { get0xQuote } from './zerox';
import { getOpenOceanQuote } from './openocean';

// CEXs
import { getBinanceQuote } from './binance';
import { getCoinbaseQuote } from './coinbase';
import { getKrakenQuote } from './kraken';
import { getOkxQuote } from './okx';
import { getBybitQuote } from './bybit';
import { getGateioQuote } from './gateio';
import { getHtxQuote } from './htx';
import { getMexcQuote } from './mexc';
import { getDodoQuote } from './dodo';

export type QuoteFetcher = (
  route: TradeRoute
) => Promise<NormalizedQuote | null>;

export interface Provider {
  name: string;
  type: ProviderType;
  getQuote: QuoteFetcher;
}

export const ALL_PROVIDERS: Provider[] = [
  // Bridge / Intent
  { name: 'orda', type: 'bridge', getQuote: getOrdaQuote },
  { name: 'li.fi', type: 'bridge', getQuote: getLifiQuote },

  // DEXs
  { name: 'uniswap', type: 'dex', getQuote: getUniswapQuote },
  { name: 'sushiswap', type: 'dex', getQuote: getSushiswapQuote },
  { name: 'curve', type: 'dex', getQuote: getCurveQuote },
  { name: 'cow swap', type: 'dex', getQuote: getCowSwapQuote },

  // Aggregators
  { name: 'paraswap', type: 'aggregator', getQuote: getParaswapQuote },
  { name: 'kyberswap', type: 'aggregator', getQuote: getKyberswapQuote },
  { name: '1inch', type: 'aggregator', getQuote: get1inchQuote },
  { name: '0x', type: 'aggregator', getQuote: get0xQuote },
  { name: 'openocean', type: 'aggregator', getQuote: getOpenOceanQuote },

  // CEXs
  { name: 'binance', type: 'cex', getQuote: getBinanceQuote },
  { name: 'coinbase', type: 'cex', getQuote: getCoinbaseQuote },
  { name: 'kraken', type: 'cex', getQuote: getKrakenQuote },
  { name: 'okx', type: 'cex', getQuote: getOkxQuote },
  { name: 'bybit', type: 'cex', getQuote: getBybitQuote },
  { name: 'gate.io', type: 'cex', getQuote: getGateioQuote },
  { name: 'htx', type: 'cex', getQuote: getHtxQuote },
  { name: 'mexc', type: 'cex', getQuote: getMexcQuote },

  // More Aggregators
  { name: 'dodo', type: 'aggregator', getQuote: getDodoQuote },
];
