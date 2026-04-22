import { TradeRoute, NormalizedQuote } from '../types';

// Coinbase spot price pairs — price is in USD terms
const PAIR_CONFIG: Record<string, { pair: string; invert: boolean }> = {
  'ETH-USDC': { pair: 'ETH-USD', invert: false },
  'USDC-ETH': { pair: 'ETH-USD', invert: true },
  'WBTC-USDC': { pair: 'BTC-USD', invert: false },
  'USDC-WBTC': { pair: 'BTC-USD', invert: true },
  'ETH-USDT': { pair: 'ETH-USD', invert: false },
  'USDT-ETH': { pair: 'ETH-USD', invert: true },
};

export async function getCoinbaseQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const pairKey = `${route.sourceToken.symbol}-${route.destToken.symbol}`;
  const config = PAIR_CONFIG[pairKey];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.coinbase.com/v2/prices/${config.pair}/spot`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const spotPrice = parseFloat(data.data?.amount);
    if (!spotPrice) return null;

    const inputAmountNum = parseFloat(route.inputAmount);
    const outputAmount = config.invert ? inputAmountNum / spotPrice : inputAmountNum * spotPrice;
    const effectiveRate = inputAmountNum > 0 ? outputAmount / inputAmountNum : 0;

    return {
      provider: 'coinbase', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate, timestamp: Date.now(),
    };
  } catch { return null; }
}
