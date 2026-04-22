import { TradeRoute, NormalizedQuote } from '../types';

const PAIR_CONFIG: Record<string, { symbol: string; invert: boolean }> = {
  'ETH-USDC': { symbol: 'ETHUSDC', invert: false },
  'USDC-ETH': { symbol: 'ETHUSDC', invert: true },
  'ETH-USDT': { symbol: 'ETHUSDT', invert: false },
  'USDT-ETH': { symbol: 'ETHUSDT', invert: true },
  'WBTC-USDC': { symbol: 'BTCUSDC', invert: false },
  'USDC-WBTC': { symbol: 'BTCUSDC', invert: true },
  'USDC-USDT': { symbol: 'USDCUSDT', invert: false },
  'USDT-USDC': { symbol: 'USDCUSDT', invert: true },
};

export async function getBybitQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const config = PAIR_CONFIG[`${route.sourceToken.symbol}-${route.destToken.symbol}`];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${config.symbol}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const ticker = data.result?.list?.[0];
    if (!ticker) return null;

    const bid = parseFloat(ticker.bid1Price);
    const ask = parseFloat(ticker.ask1Price);
    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / ask : inputAmountNum * bid;

    return {
      provider: 'bybit', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch { return null; }
}
