import { TradeRoute, NormalizedQuote } from '../types';

const PAIR_CONFIG: Record<string, { symbol: string; invert: boolean }> = {
  'ETH-USDC': { symbol: 'ethusdc', invert: false },
  'USDC-ETH': { symbol: 'ethusdc', invert: true },
  'ETH-USDT': { symbol: 'ethusdt', invert: false },
  'USDT-ETH': { symbol: 'ethusdt', invert: true },
  'WBTC-USDC': { symbol: 'btcusdc', invert: false },
  'USDC-WBTC': { symbol: 'btcusdc', invert: true },
};

export async function getHtxQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const config = PAIR_CONFIG[`${route.sourceToken.symbol}-${route.destToken.symbol}`];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.huobi.pro/market/detail/merged?symbol=${config.symbol}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 'ok' || !data.tick) return null;

    const bid = data.tick.bid[0];
    const ask = data.tick.ask[0];
    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / ask : inputAmountNum * bid;

    return {
      provider: 'htx', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch { return null; }
}
