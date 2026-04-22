import { TradeRoute, NormalizedQuote } from '../types';

const PAIR_CONFIG: Record<string, { pair: string; invert: boolean }> = {
  'ETH-USDC': { pair: 'ETH_USDC', invert: false },
  'USDC-ETH': { pair: 'ETH_USDC', invert: true },
  'ETH-USDT': { pair: 'ETH_USDT', invert: false },
  'USDT-ETH': { pair: 'ETH_USDT', invert: true },
  'WBTC-USDC': { pair: 'BTC_USDC', invert: false },
  'USDC-WBTC': { pair: 'BTC_USDC', invert: true },
  'USDC-USDT': { pair: 'USDC_USDT', invert: false },
  'USDT-USDC': { pair: 'USDC_USDT', invert: true },
};

export async function getGateioQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const config = PAIR_CONFIG[`${route.sourceToken.symbol}-${route.destToken.symbol}`];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${config.pair}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.[0]) return null;

    const bid = parseFloat(data[0].highest_bid);
    const ask = parseFloat(data[0].lowest_ask);
    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / ask : inputAmountNum * bid;

    return {
      provider: 'gate.io', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch { return null; }
}
