import { TradeRoute, NormalizedQuote } from '../types';

const PAIR_CONFIG: Record<string, { symbol: string; invert: boolean }> = {
  'ETH-USDC': { symbol: 'ETHUSDC', invert: false },
  'USDC-ETH': { symbol: 'ETHUSDC', invert: true },
  'ETH-USDT': { symbol: 'ETHUSDT', invert: false },
  'USDT-ETH': { symbol: 'ETHUSDT', invert: true },
  'WBTC-USDC': { symbol: 'XBTUSDC', invert: false },
  'USDC-WBTC': { symbol: 'XBTUSDC', invert: true },
};

export async function getKrakenQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const pairKey = `${route.sourceToken.symbol}-${route.destToken.symbol}`;
  const config = PAIR_CONFIG[pairKey];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${config.symbol}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.error?.length > 0) return null;

    const tickerKey = Object.keys(data.result)[0];
    if (!tickerKey) return null;
    const ticker = data.result[tickerKey];
    const bidPrice = parseFloat(ticker.b[0]);
    const askPrice = parseFloat(ticker.a[0]);

    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / askPrice : inputAmountNum * bidPrice;
    const effectiveRate = inputAmountNum > 0 ? outputAmount / inputAmountNum : 0;

    return {
      provider: 'kraken', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate, timestamp: Date.now(),
    };
  } catch { return null; }
}
