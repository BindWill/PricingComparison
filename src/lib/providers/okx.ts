import { TradeRoute, NormalizedQuote } from '../types';

const PAIR_CONFIG: Record<string, { instId: string; invert: boolean }> = {
  'ETH-USDC': { instId: 'ETH-USDC', invert: false },
  'USDC-ETH': { instId: 'ETH-USDC', invert: true },
  'ETH-USDT': { instId: 'ETH-USDT', invert: false },
  'USDT-ETH': { instId: 'ETH-USDT', invert: true },
  'WBTC-USDC': { instId: 'BTC-USDC', invert: false },
  'USDC-WBTC': { instId: 'BTC-USDC', invert: true },
};

export async function getOkxQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const pairKey = `${route.sourceToken.symbol}-${route.destToken.symbol}`;
  const config = PAIR_CONFIG[pairKey];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://www.okx.com/api/v5/market/ticker?instId=${config.instId}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.code !== '0' || !data.data?.[0]) return null;

    const ticker = data.data[0];
    const bidPrice = parseFloat(ticker.bidPx);
    const askPrice = parseFloat(ticker.askPx);

    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / askPrice : inputAmountNum * bidPrice;
    const effectiveRate = inputAmountNum > 0 ? outputAmount / inputAmountNum : 0;

    return {
      provider: 'okx', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate, timestamp: Date.now(),
    };
  } catch { return null; }
}
